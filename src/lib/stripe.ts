import { loadStripe, type Stripe } from "@stripe/stripe-js";

// "sandbox" is test mode (no real money); "live" takes real payments.
export type StripeEnv = "sandbox" | "live";

const clientToken = import.meta.env.VITE_PAYMENTS_CLIENT_TOKEN as string | undefined;

// The mode comes from the token itself. No token means payments are not
// connected: that is "off", never live.
export function stripeEnvFromToken(token: string | undefined | null): StripeEnv | null {
  if (token?.startsWith("pk_test_")) return "sandbox";
  if (token?.startsWith("pk_live_")) return "live";
  return null;
}

export function paymentsConfigured(): boolean {
  return stripeEnvFromToken(clientToken) !== null;
}

export function getStripeEnvironment(): StripeEnv {
  const env = stripeEnvFromToken(clientToken);
  if (!env) throw new Error("Payments aren't open yet.");
  return env;
}

// What members read wherever paying or payouts would start while payments are off.
export const PAYMENTS_CLOSED_MESSAGE = "Payments aren't open yet. You'll be able to pay here as soon as they are.";
export const PAYOUTS_CLOSED_MESSAGE = "Payouts aren't open yet. Your sales and earnings are still recorded below.";

let stripePromise: Promise<Stripe | null> | null = null;

export function getStripe(): Promise<Stripe | null> {
  if (!stripePromise) {
    getStripeEnvironment();
    stripePromise = loadStripe(clientToken as string);
  }
  return stripePromise;
}
