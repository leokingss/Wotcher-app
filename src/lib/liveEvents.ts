/** Rules for live events: a Go Live Together broadcast about one of the host's posts, with items to open. */

/** Items a host can feature in one event; mirrors limit_live_room_items in the database. */
export const MAX_EVENT_ITEMS = 12;
/** An event can be planned this far ahead. */
export const MAX_EVENT_DAYS_AHEAD = 30;
export const EVENT_TITLE_MAX = 80;

export type EventPhase = "upcoming" | "due" | "live" | "ended";

/** Where an event stands: waiting for its time, time reached but not started, live, or over. */
export const eventPhase = (status: string, startsAt: string | null | undefined, nowMs = Date.now()): EventPhase => {
  if (status === "live") return "live";
  if (status !== "scheduled") return "ended";
  const start = startsAt ? new Date(startsAt).getTime() : NaN;
  return Number.isFinite(start) && start > nowMs ? "upcoming" : "due";
};

/** "Starts in 2 h 5 min", in the largest two units that matter. */
export const eventStartLabel = (startsAt: string, nowMs = Date.now()): string => {
  const minutes = Math.ceil((new Date(startsAt).getTime() - nowMs) / 60_000);
  if (!Number.isFinite(minutes) || minutes <= 0) return "Starting any moment";
  if (minutes < 60) return `Starts in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `Starts in ${hours} h ${minutes % 60} min` : `Starts in ${hours} h`;
  const days = Math.floor(hours / 24);
  return hours % 24 ? `Starts in ${days} d ${hours % 24} h` : `Starts in ${days} d`;
};

/** Why a chosen start time can't be used, or null when it can. */
export const eventStartProblem = (value: string, nowMs = Date.now()): string | null => {
  const start = new Date(value).getTime();
  if (!value || !Number.isFinite(start)) return "Choose a date and time.";
  if (start <= nowMs) return "Choose a time in the future, or go live now.";
  if (start > nowMs + MAX_EVENT_DAYS_AHEAD * 86_400_000) return `Choose a time within the next ${MAX_EVENT_DAYS_AHEAD} days.`;
  return null;
};

/** The event's name: what the host typed, else the start of the post's words. */
export const eventTitle = (typed: string, postText?: string | null): string => {
  const clean = (text: string) => text.trim().replace(/\s+/g, " ");
  const title = clean(typed) || clean(postText ?? "") || "Live event";
  return title.length > EVENT_TITLE_MAX ? `${title.slice(0, EVENT_TITLE_MAX - 1).trimEnd()}…` : title;
};

/** Picks or unpicks an item; a full list refuses new items. */
export const toggleEventItem = (chosen: string[], id: string): string[] =>
  chosen.includes(id) ? chosen.filter((x) => x !== id) : chosen.length >= MAX_EVENT_ITEMS ? chosen : [...chosen, id];

/** Plain wording for what the backend refused. */
export const liveEventError = (message?: string): string => {
  const m = message ?? "";
  if (m.includes("at most 12 items")) return `An event can feature up to ${MAX_EVENT_ITEMS} items.`;
  if (m.includes("row-level security")) return "You can only feature your own items that are still for sale.";
  return "Something went wrong. Please try again.";
};
