import { describe, expect, it } from "vitest";
import { auctionPhase, minNextBid, nextPhaseChange, resolveAuctionWindow } from "./auctionSchedule";

const NOW = new Date("2026-12-16T12:00:00Z").getTime();
const at = (h: number) => new Date(NOW + h * 3_600_000).toISOString();

describe("auctionPhase", () => {
  it("is scheduled before the start time", () => {
    expect(auctionPhase({ starts_at: at(2), ends_at: at(5), status: "active" }, NOW)).toBe("scheduled");
  });
  it("is live between start and end", () => {
    expect(auctionPhase({ starts_at: at(-1), ends_at: at(5), status: "active" }, NOW)).toBe("live");
    expect(auctionPhase({ starts_at: null, ends_at: at(5), status: "active" }, NOW)).toBe("live");
  });
  it("is ended after the end time or once closed", () => {
    expect(auctionPhase({ starts_at: at(-5), ends_at: at(-1), status: "active" }, NOW)).toBe("ended");
    expect(auctionPhase({ starts_at: at(-1), ends_at: at(5), status: "cancelled" }, NOW)).toBe("ended");
  });
});

describe("nextPhaseChange", () => {
  it("opens at the scheduled start, then closes at the end", () => {
    const l = { starts_at: at(2), ends_at: at(5), status: "active" };
    expect(nextPhaseChange(l, NOW)).toBe(new Date(at(2)).getTime());
    expect(auctionPhase(l, new Date(at(2)).getTime())).toBe("live");
    expect(nextPhaseChange(l, NOW + 3 * 3_600_000)).toBe(new Date(at(5)).getTime());
  });
  it("has nothing left to change once ended", () => {
    expect(nextPhaseChange({ starts_at: at(-5), ends_at: at(-1), status: "active" }, NOW)).toBeNull();
  });
});

describe("minNextBid", () => {
  it("lets the first bid equal the starting bid", () => {
    expect(minNextBid(50, null)).toBe(50);
  });
  it("needs at least 1 more than the highest bid afterwards", () => {
    expect(minNextBid(50, 72)).toBe(73);
  });
});

describe("resolveAuctionWindow", () => {
  it("starts now and ends after the chosen length", () => {
    expect(resolveAuctionWindow({ startNow: true, length: "3d" }, NOW)).toEqual({ ok: true, startsAt: null, endsAt: at(72) });
  });
  it("counts the length from a scheduled start", () => {
    expect(resolveAuctionWindow({ startNow: false, startAt: at(24), length: "1d" }, NOW)).toEqual({ ok: true, startsAt: at(24), endsAt: at(48) });
  });
  it("refuses a start in the past", () => {
    expect(resolveAuctionWindow({ startNow: false, startAt: at(-1), length: "1d" }, NOW).ok).toBe(false);
    expect(resolveAuctionWindow({ startNow: false, length: "1d" }, NOW).ok).toBe(false);
  });
  it("refuses an end that is not after the start", () => {
    expect(resolveAuctionWindow({ startNow: false, startAt: at(24), length: "custom", customEnd: at(12) }, NOW).ok).toBe(false);
    expect(resolveAuctionWindow({ startNow: true, length: "custom", customEnd: at(-2) }, NOW).ok).toBe(false);
    expect(resolveAuctionWindow({ startNow: true, length: "custom" }, NOW).ok).toBe(false);
  });
  it("accepts a custom end after the start", () => {
    expect(resolveAuctionWindow({ startNow: false, startAt: at(1), length: "custom", customEnd: at(3) }, NOW)).toEqual({ ok: true, startsAt: at(1), endsAt: at(3) });
  });
});
