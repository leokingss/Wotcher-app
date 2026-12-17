import { describe, expect, it } from "vitest";
import { isAuctionRoomOpen, liveAuctionStage, mergeAuctionFeed, quickBidAmounts } from "./liveAuction";

const NOW = new Date("2026-12-17T12:00:00Z").getTime();
const at = (mins: number) => new Date(NOW + mins * 60_000).toISOString();

describe("live auction rooms", () => {
  it("takes bids only between the item's start and end time", () => {
    expect(liveAuctionStage({ status: "active", starts_at: at(5), ends_at: at(60) }, NOW)).toBe("scheduled");
    expect(liveAuctionStage({ status: "active", starts_at: at(-5), ends_at: at(60) }, NOW)).toBe("live");
    expect(liveAuctionStage({ status: "active", starts_at: null, ends_at: at(60) }, NOW)).toBe("live");
  });

  it("keeps 'time is up' apart from a confirmed winner", () => {
    expect(liveAuctionStage({ status: "active", ends_at: at(-1) }, NOW)).toBe("closing");
    expect(liveAuctionStage({ status: "sold", ends_at: at(-1) }, NOW)).toBe("sold");
    expect(liveAuctionStage({ status: "ended", ends_at: at(-1) }, NOW)).toBe("unsold");
    expect(liveAuctionStage({ status: "cancelled", ends_at: at(60) }, NOW)).toBe("unsold");
  });

  it("lists a room only while it is open and its auction has not closed", () => {
    const running = { status: "active", ends_at: at(10) };
    expect(isAuctionRoomOpen("live", running, NOW)).toBe(true);
    expect(isAuctionRoomOpen("live", { status: "active", starts_at: at(5), ends_at: at(10) }, NOW)).toBe(true);
    expect(isAuctionRoomOpen("ended", running, NOW)).toBe(false);
    expect(isAuctionRoomOpen("live", { status: "active", ends_at: at(-1) }, NOW)).toBe(false);
    expect(isAuctionRoomOpen("live", { status: "sold", ends_at: at(-1) }, NOW)).toBe(false);
    expect(isAuctionRoomOpen("live", null, NOW)).toBe(false);
  });

  it("offers the smallest allowed bid first, then 5 and 10 more", () => {
    expect(quickBidAmounts(20, null)).toEqual([20, 25, 30]);
    expect(quickBidAmounts(20, 48)).toEqual([49, 54, 59]);
  });

  it("shows chat and bids together in the order they happened", () => {
    const feed = mergeAuctionFeed(
      [
        { id: "1", user_id: "a", body: "hello", created_at: at(1) },
        { id: "2", user_id: "b", body: null, created_at: at(2) },
        { id: "3", user_id: "a", body: "nice", created_at: at(4) },
      ],
      [
        { id: "9", bidder_id: "b", amount: 30, created_at: at(3) },
        { id: "8", bidder_id: "a", amount: 25, created_at: at(0) },
      ],
    );
    expect(feed.map((l) => (l.kind === "bid" ? l.amount : l.text))).toEqual([25, "hello", 30, "nice"]);
    expect(mergeAuctionFeed([], [{ id: "1", bidder_id: "a", amount: 1, created_at: at(0) }, { id: "2", bidder_id: "a", amount: 2, created_at: at(1) }], 1)).toHaveLength(1);
  });
});
