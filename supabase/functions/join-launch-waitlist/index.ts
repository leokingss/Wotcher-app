import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { input } from "./input.ts";
import { notifyOwner } from "npm:@lovable.dev/email-js@0.12.0";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  if (req.method !== "POST") return reply({ error: "Use POST" }, 405);
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply({ error: "Enter a valid email and agree to invitation emails." }, 400);
  if (parsed.data.trap) return reply({ ok: true });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const id = crypto.randomUUID();
  const { error } = await db.from("launch_waitlist").insert({ id, email: parsed.data.email });
  if (error?.code === "23505") return reply({ ok: true });
  if (error) return reply({ error: "Your place couldn't be saved. Please try again." }, 500);
  const result = await notifyOwner({ subject: "New Wotcher waiting-list member", text: `A visitor joined the Wotcher launch waiting list.\nEmail: ${parsed.data.email}\nView the list in staff Invites.`, replyTo: parsed.data.email }, { apiKey: Deno.env.get("LOVABLE_API_KEY"), idempotencyKey: `launch-waitlist-${id}` });
  console.log("owner notification", JSON.stringify(result));
  return reply({ ok: true });
});
