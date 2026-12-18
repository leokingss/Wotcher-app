import { describe, expect, it } from "vitest";
import { availableLeads, canSetReminder, formatLead, reminderNotificationText, reminderTime, suggestedLead } from "./auctionReminders";

const END = "2027-01-01T12:00:00.000Z";
const at = (iso: string) => new Date(iso).getTime();

describe("auction reminders", () => {
  it("fires the chosen number of minutes before the auction ends", () => {
    expect(reminderTime(END, 10)).toBe(at("2027-01-01T11:50:00.000Z"));
    expect(reminderTime(END, 120)).toBe(at("2027-01-01T10:00:00.000Z"));
    expect(reminderTime(null, 10)).toBeNull();
  });

  it("cannot be set once its time has passed", () => {
    expect(canSetReminder(END, 30, at("2027-01-01T11:00:00.000Z"))).toBe(true);
    expect(canSetReminder(END, 30, at("2027-01-01T11:30:00.000Z"))).toBe(false);
    expect(canSetReminder(END, 60, at("2027-01-01T11:20:00.000Z"))).toBe(false);
  });

  it("describes the lead time", () => {
    expect(formatLead(15)).toBe("15 min");
    expect(formatLead(120)).toBe("2 hr");
    expect(formatLead(1440)).toBe("1 day");
    expect(reminderNotificationText(30)).toBe("reminder — ends in 30 min");
  });

  it("offers a reminder before the auction starts only while that time is ahead", () => {
    const START = "2027-01-01T12:00:00.000Z";
    expect(suggestedLead("start", START, at("2027-01-01T09:00:00.000Z"))).toBe(15);
    expect(suggestedLead("start", START, at("2027-01-01T11:48:00.000Z"))).toBe(10);
    expect(suggestedLead("start", START, at("2027-01-01T12:01:00.000Z"))).toBeNull();
    expect(suggestedLead("start", null)).toBeNull();
  });

  it("suggests one hour before the auction closes, or the longest time still possible", () => {
    expect(suggestedLead("end", END, at("2027-01-01T09:00:00.000Z"))).toBe(60);
    expect(suggestedLead("end", END, at("2027-01-01T11:40:00.000Z"))).toBe(15);
    expect(availableLeads(END, at("2027-01-01T11:40:00.000Z")).map((p) => p.minutes)).toEqual([10, 15]);
  });

  it("words a start reminder differently from a closing one", () => {
    expect(reminderNotificationText(15, "start")).toBe("reminder — bidding opens in 15 min");
    expect(reminderNotificationText(60, "end")).toBe("reminder — ends in 1 hr");
  });
});
