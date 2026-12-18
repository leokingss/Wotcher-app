// Sends only for a real notification row. Callers cannot choose a recipient,
// template or message data; the notification is the single source of truth.
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3.25.76";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const bodySchema = z.object({ notificationId: z.string().uuid() }).strict();
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(SUPABASE_URL, SERVICE_KEY);

  let body: z.infer<typeof bodySchema>;
  try {
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) return json({ error: "Invalid notification", fields: parsed.error.flatten() }, 400);
    body = parsed.data;
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const { data: notification, error } = await admin
    .from("notifications")
    .select("id, user_id, type, listing_id, metadata")
    .eq("id", body.notificationId)
    .maybeSingle();
  if (error || !notification) return json({ skipped: true, reason: "not_found" });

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
    case "item_sold":
      templateName = "item-sold";
      templateData = { itemTitle, salePrice: amount, listingUrl };
      break;
    default:
      return json({ skipped: true, reason: "not_emailable" });
  }

  const { data: user, error: userError } = await admin.auth.admin.getUserById(notification.user_id);
  if (userError || !user?.user?.email) return json({ skipped: true, reason: "no_email" });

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
  const result = await response.text();
  return json({ ok: response.ok, status: response.status, response: result });
});
