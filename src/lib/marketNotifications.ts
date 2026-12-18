/** Notifications sent by the app itself rather than by another member. */
export type SystemNotificationType = "auction_opened" | "payout_sent";

const money = (cents: unknown, currency: unknown): string => {
  const n = Number(cents);
  if (!Number.isFinite(n)) return "";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: String(currency || "usd").toUpperCase() }).format(n / 100);
  } catch {
    return (n / 100).toFixed(2);
  }
};

/** Wording for an app notification, or null when the type is a member's action. */
export const systemNotificationText = (type: string, metadata?: Record<string, any> | null): string | null => {
  if (type === "auction_opened") return "Your auction is now open for bids";
  if (type === "payout_sent") {
    const amount = money(metadata?.amount_cents, metadata?.currency);
    return amount ? `Your payout of ${amount} is on its way to your bank` : "Your payout is on its way to your bank";
  }
  return null;
};
