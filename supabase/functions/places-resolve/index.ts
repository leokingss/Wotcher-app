import { createClient } from "npm:@supabase/supabase-js@2.45.0";
import { z } from "npm:zod@3.25.76";
import { verifyPlaceSelection } from "../_shared/place-selection.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_maps";
const FIELD_MASK = "id,displayName,formattedAddress,location,types,addressComponents";
const rateBucket = new Map<string, { count: number; reset: number }>();
function checkRate(uid: string) {
  const now = Date.now();
  const bucket = rateBucket.get(uid);
  if (!bucket || now > bucket.reset) {
    rateBucket.set(uid, { count: 1, reset: now + 10_000 });
    return true;
  }
  if (bucket.count >= 20) return false;
  bucket.count++;
  return true;
}
const pickComponent = (components: any[] | undefined, type: string) =>
  components?.find((component) => component.types?.includes(type))?.longText ?? null;
function classifyType(types: string[] = []) {
  if (types.includes("locality") || types.includes("postal_town")) return "city";
  if (types.includes("postal_code")) return "postcode";
  if (types.includes("street_address") || types.includes("premise")) return "address";
  if (types.includes("tourist_attraction") || types.includes("landmark")) return "landmark";
  return "venue";
}
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
const requestSchema = z.object({
  place_id: z.string().min(1).max(256).regex(/^[A-Za-z0-9_\-]+$/),
  selection_token: z.string().min(20).max(2000),
}).strict();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    const GOOGLE_MAPS_API_KEY = Deno.env.get("GOOGLE_MAPS_API_KEY");
    if (!LOVABLE_API_KEY || !GOOGLE_MAPS_API_KEY) return json({ error: "Connector not configured" }, 500);

    const memberClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: userData } = await memberClient.auth.getUser();
    const user = userData.user;
    if (!user) return json({ error: "Unauthorized" }, 401);
    if (!checkRate(user.id)) return json({ error: "Rate limit exceeded" }, 429);

    const parsed = requestSchema.safeParse(await req.json());
    if (!parsed.success) return json({ error: "Invalid place selection", fields: parsed.error.flatten() }, 400);
    const { place_id: placeId, selection_token: selectionToken } = parsed.data;
    if (!await verifyPlaceSelection(selectionToken, placeId, user.id)) {
      return json({ error: "Choose a place from the search results again" }, 403);
    }

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);
    const { data: existing } = await admin
      .from("locations")
      .select("*")
      .eq("provider", "google")
      .eq("provider_place_id", placeId)
      .maybeSingle();
    if (existing) return json({ location: existing });

    const response = await fetch(`${GATEWAY_URL}/places/v1/places/${encodeURIComponent(placeId)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "X-Connection-Api-Key": GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": FIELD_MASK,
      },
    });
    const data = await response.json();
    if (!response.ok) return json({ error: "Place lookup failed" }, 502);
    const lat = data.location?.latitude;
    const lng = data.location?.longitude;
    if (typeof lat !== "number" || typeof lng !== "number") return json({ error: "Place missing coordinates" }, 400);

    const place = {
      provider: "google",
      provider_place_id: data.id,
      name: data.displayName?.text ?? "",
      formatted_address: data.formattedAddress ?? null,
      city: pickComponent(data.addressComponents, "locality") || pickComponent(data.addressComponents, "postal_town") || pickComponent(data.addressComponents, "administrative_area_level_2"),
      region: pickComponent(data.addressComponents, "administrative_area_level_1"),
      country: pickComponent(data.addressComponents, "country"),
      latitude: lat,
      longitude: lng,
      place_type: classifyType(data.types),
    };
    const { data: inserted, error } = await admin.from("locations").insert(place).select().single();
    if (error) return json({ error: "Could not save this place" }, 500);
    return json({ location: inserted });
  } catch (error: unknown) {
    console.error("places-resolve error", error instanceof Error ? error.message : "Unknown");
    return json({ error: "Could not resolve this place" }, 500);
  }
});
