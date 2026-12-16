import { describe, expect, it } from "vitest";
import { canSetReminder, formatLead, reminderNotificationText, reminderTime } from "./auctionReminders";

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
});
