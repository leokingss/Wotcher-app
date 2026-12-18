// Internal only: the database calls this when it records an emailable
// notification, identifying itself with a private key members cannot read.
// The notification row is the single source of truth, and each one is
// claimed before sending so it can never produce more than one email.
import { createClient } from "npm:@supabase/supabase-js@2";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "npm:zod@3.25.76";

const bodySchema = z.object({ notificationId: z.string().uuid() }).strict();
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { "Content-Type": "application/json" },
});
const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
const EMAILABLE = ["outbid", "auction_won", "item_sold"];

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(SUPABASE_URL, SERVICE_KEY);

  // Only the app's own database may ask for an email.
  const provided = req.headers.get("x-internal-key") ?? "";
  const { data: keyRow } = await admin
    .from("internal_keys").select("value").eq("name", "notify_user").maybeSingle();
  if (!provided || !keyRow?.value || !timingSafeEqual(digest(provided), digest(keyRow.value))) {
    return json({ error: "Unauthorized" }, 401);
  }

  let body: z.infer<typeof bodySchema>;
  try {
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) return json({ error: "Invalid notification", fields: parsed.error.flatten() }, 400);
    body = parsed.data;
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  // Claim the notification: a second request for the same one finds nothing.
  const { data: notification, error } = await admin
    .from("notifications")
    .update({ email_queued_at: new Date().toISOString() })
    .eq("id", body.notificationId)
    .is("email_queued_at", null)
    .in("type", EMAILABLE)
    .select("id, user_id, type, listing_id, metadata")
    .maybeSingle();
  if (error || !notification) return json({ skipped: true });

  let templateName: string;
  let templateData: Record<string, unknown>;
  const metadata = (notification.metadata ?? {}) as Record<string, unknown>;
  const amount = metadata.amount == null ? undefined : Number(metadata.amount).toFixed(2);
  const itemTitle = String(metadata.title ?? "an auction");
  const listingUrl = notification.listing_id
    ? `https://wotcher-app.lovable.app/?listing=${notification.listing_id}`
    : "https://wotcher-app.lovable.app/";

  switch (notification.type) {
    case "outbid":
      templateName = "outbid";
      templateData = { itemTitle, newBid: amount, listingUrl };
      break;
    case "auction_won":
      templateName = "auction-won";
      templateData = { itemTitle, finalBid: amount, listingUrl };
      break;
    default:
      templateName = "item-sold";
      templateData = { itemTitle, salePrice: amount, listingUrl };
  }

  const { data: user, error: userError } = await admin.auth.admin.getUserById(notification.user_id);
  if (userError || !user?.user?.email) return json({ skipped: true });

  const response = await fetch(`${SUPABASE_URL}/functions/v1/send-transactional-email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVICE_KEY}` },
    body: JSON.stringify({
      templateName,
      recipientEmail: user.user.email,
      idempotencyKey: `notification-${notification.id}`,
      templateData,
    }),
  });
  await response.text();
  return json({ ok: response.ok });
});
