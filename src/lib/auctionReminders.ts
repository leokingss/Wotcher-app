/** How long before an auction ends a member can ask to be reminded. */
export const REMINDER_PRESETS: { label: string; minutes: number }[] = [
  { label: "10 min", minutes: 10 },
  { label: "15 min", minutes: 15 },
  { label: "30 min", minutes: 30 },
  { label: "1 hr", minutes: 60 },
  { label: "2 hr", minutes: 120 },
  { label: "6 hr", minutes: 360 },
  { label: "12 hr", minutes: 720 },
  { label: "1 day", minutes: 1440 },
];

/** A reminder counts down to the auction opening ("start") or closing ("end"). */
export type ReminderKind = "start" | "end";

/** What the Watch question pre-selects: 15 minutes before it opens, 1 hour before it closes. */
export const DEFAULT_LEAD: Record<ReminderKind, number> = { start: 15, end: 60 };

/** The lead times still ahead for a reminder before the given moment (the start or the end). */
export const availableLeads = (at: string | null | undefined, now = Date.now()) =>
  REMINDER_PRESETS.filter((p) => canSetReminder(at, p.minutes, now));

/** The lead to pre-select: the usual one when still possible, else the longest one that is. */
export const suggestedLead = (kind: ReminderKind, at: string | null | undefined, now = Date.now()): number | null => {
  const leads = availableLeads(at, now).map((p) => p.minutes);
  if (leads.length === 0) return null;
  return leads.includes(DEFAULT_LEAD[kind]) ? DEFAULT_LEAD[kind] : leads[leads.length - 1];
};

/** When the reminder fires: the auction's start or end time minus the chosen lead. */
export const reminderTime = (endsAt: string | null | undefined, minutes: number): number | null => {
  if (!endsAt) return null;
  const ends = new Date(endsAt).getTime();
  if (Number.isNaN(ends)) return null;
  return ends - minutes * 60_000;
};

/** A reminder can only be set while its time is still ahead. */
export const canSetReminder = (endsAt: string | null | undefined, minutes: number, now = Date.now()): boolean => {
  const at = reminderTime(endsAt, minutes);
  return at != null && at > now;
};

export const formatLead = (minutes: number): string => {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${minutes / 60} hr`;
  const days = minutes / 1440;
  return `${days} day${days === 1 ? "" : "s"}`;
};

/** Text shown for a delivered reminder notification. */
export const reminderNotificationText = (minutes: number | null | undefined, kind: ReminderKind | null = "end"): string => {
  if (kind === "start") return minutes ? `reminder — bidding opens in ${formatLead(minutes)}` : "reminder — bidding opens soon";
  return minutes ? `reminder — ends in ${formatLead(minutes)}` : "reminder — ending soon";
};
