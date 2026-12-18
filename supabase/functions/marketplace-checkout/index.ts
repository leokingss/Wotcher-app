// Creates a Stripe Checkout session for either a buy-now purchase or settlement
// of a won auction. Platform takes 12% of the gross; the rest is the seller's
// net, sent to the seller's bank by release-eligible-payouts after delivery.
// The payment form is shown inside the app (embedded checkout).
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  corsHeaders,
  createStripeClient,
  isStripeEnvConfigured,
  ITEM_TAX_CODE,
  parseStripeEnv,
  PLATFORM_FEE_BPS,
  type StripeEnv,
} from "../_shared/stripe.ts";
import { appOrigin } from "../_shared/app-origin.ts";

// Finds the buyer's payment customer by their member id, or creates one, so
// their payments can be looked up later.
async function resolveOrCreateCustomer(
  stripe: ReturnType<typeof createStripeClient>,
  options: { email?: string; userId: string },
): Promise<string> {
  if (!/^[a-zA-Z0-9_-]+$/.test(options.userId)) throw new Error("Invalid userId");
  const found = await stripe.customers.search({
    query: `metadata['userId']:'${options.userId}'`,
    limit: 1,
  });
  if (found.data.length) return found.data[0].id;
  if (options.email) {
    const existing = await stripe.customers.list({ email: options.email, limit: 1 });
    if (existing.data.length) {
      const customer = existing.data[0];
      if (customer.metadata?.userId !== options.userId) {
        await stripe.customers.update(customer.id, {
          metadata: { ...customer.metadata, userId: options.userId },
        });
      }
      return customer.id;
    }
  }
  const created = await stripe.customers.create({
    ...(options.email && { email: options.email }),
    metadata: { userId: options.userId },
  });
  return created.id;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Unauthorized" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData } = await userClient.auth.getUser();
    const user = userData?.user;
    if (!user) return json({ error: "Unauthorized" }, 401);

    const body = await req.json().catch(() => ({}));
    const listingId: string | undefined = body.listing_id;
    let STRIPE_ENV: StripeEnv;
    try { STRIPE_ENV = parseStripeEnv(body.environment); } catch (e) { return json({ error: (e as Error).message }, 400); }
    if (!isStripeEnvConfigured(STRIPE_ENV)) {
      // Payments are not connected: say so plainly instead of failing.
      return json({ unavailable: true, reason: "payments_not_connected" });
    }
    const origin = appOrigin(req);
    const returnUrl = `${origin}/orders?paid=1&session_id={CHECKOUT_SESSION_ID}`;
    const shipping = body.shipping ?? null;

    if (typeof listingId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(listingId)) {
      return json({ error: "listing_id required" }, 400);
    }

    // The buyer must be allowed to see the item: private or circle-only
    // items cannot be bought by guessing their id.
    const { data: visible } = await userClient
      .from("listings").select("id").eq("id", listingId).maybeSingle();
    if (!visible) return json({ error: "Listing not found" }, 404);

    const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Buying needs the member's name and contact details on their buyer profile.
    const { data: buyerDetails, error: bErr } = await admin
      .from("buyer_profiles")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (bErr) return json({ error: "Could not check your buyer profile" }, 500);
    if (!buyerDetails) {
      return json({ error: "Add your name and contact details to your buyer profile first" }, 400);
    }

    const { data: listing, error: lErr } = await admin
      .from("listings")
      .select("*")
      .eq("id", listingId)
      .single();
    if (lErr || !listing) return json({ error: "Listing not found" }, 404);
    if (listing.seller_id === user.id) return json({ error: "Cannot buy your own listing" }, 400);

    const { data: suspended } = await admin.rpc("is_seller_suspended", { _user_id: listing.seller_id });
    if (suspended === true) return json({ error: "This seller is currently suspended. Please try again later." }, 403);

    let kind: "buy_now" | "auction_win";
    let amount: number;

    if (listing.type === "fixed") {
      if (listing.status !== "active") return json({ error: "Listing not active" }, 400);
      kind = "buy_now";
      amount = Number(listing.price);
    } else {
      // auction
      if (listing.status !== "sold") return json({ error: "Auction not settled" }, 400);
      if (listing.current_bidder_id !== user.id) return json({ error: "You did not win this auction" }, 403);
      kind = "auction_win";
      amount = Number(listing.current_bid);
    }
    if (!amount || amount <= 0) return json({ error: "Invalid amount" }, 400);

    const amountCents = Math.round(amount * 100);
    const platformFeeCents = Math.round((amountCents * PLATFORM_FEE_BPS) / 10000);
    const sellerNetCents = amountCents - platformFeeCents;

    // Reuse pending order if one exists for this listing+buyer
    const { data: existing } = await admin
      .from("marketplace_orders")
      .select("id, stripe_checkout_session_id, status")
      .eq("listing_id", listingId)
      .eq("buyer_id", user.id)
      .eq("environment", STRIPE_ENV)
      .in("status", ["pending"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const stripe = createStripeClient(STRIPE_ENV);

    // Separate charges + manual transfers: buyer pays the platform; funds
    // sit on the platform balance until release-eligible-payouts transfers
    // seller_net_cents to the seller's connected account after the hold
    // period following delivery.
    const piMetadata = {
      listing_id: listing.id,
      buyer_id: user.id,
      seller_id: listing.seller_id,
      kind,
      platform_fee_cents: String(platformFeeCents),
      seller_net_cents: String(sellerNetCents),
    };

    const customerId = await resolveOrCreateCustomer(stripe, {
      email: user.email ?? undefined,
      userId: user.id,
    });

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      ui_mode: "embedded_page",
      return_url: returnUrl,
      customer: customerId,
      customer_update: { address: "auto" },
      line_items: [{
        price_data: {
          currency: "usd",
          unit_amount: amountCents,
          tax_behavior: "exclusive",
          product_data: {
            name: listing.title,
            tax_code: ITEM_TAX_CODE,
            description: listing.description?.slice(0, 500) || undefined,
          },
        },
        quantity: 1,
      }],
      automatic_tax: { enabled: true },
      metadata: {
        listing_id: listing.id,
        buyer_id: user.id,
        seller_id: listing.seller_id,
        kind,
        platform_fee_cents: String(platformFeeCents),
        seller_net_cents: String(sellerNetCents),
        payout_mode: "separate",
      },
      payment_intent_data: { metadata: piMetadata, description: listing.title },
    });

    if (existing) {
      await admin.from("marketplace_orders").update({
        amount_cents: amountCents,
        platform_fee_cents: platformFeeCents,
        seller_net_cents: sellerNetCents,
        stripe_checkout_session_id: session.id,
        shipping,
        kind,
      }).eq("id", existing.id);
    } else {
      await admin.from("marketplace_orders").insert({
        listing_id: listing.id,
        buyer_id: user.id,
        seller_id: listing.seller_id,
        kind,
        amount_cents: amountCents,
        platform_fee_cents: platformFeeCents,
        seller_net_cents: sellerNetCents,
        currency: "usd",
        status: "pending",
        stripe_checkout_session_id: session.id,
        environment: STRIPE_ENV,
        shipping,
      });
    }

    return json({ clientSecret: session.client_secret, session_id: session.id });
  } catch (e) {
    console.error("marketplace-checkout error", e);
    return json({ error: (e as Error).message }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
