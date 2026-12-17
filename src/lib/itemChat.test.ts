import { describe, expect, it } from "vitest";
import { buildListingRef, canMessageAbout, itemBelongsInChat, itemChatPath, itemPriceLabel, parseListingRef } from "./itemChat";

const ID = "3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

describe("itemPriceLabel", () => {
  it("shows the price of a buy-now item", () => {
    expect(itemPriceLabel({ id: ID, title: "Mug", type: "fixed", price: 18 })).toBe("$18");
  });
  it("shows the current bid of an auction, or its starting bid before anyone bids", () => {
    expect(itemPriceLabel({ id: ID, title: "Clock", type: "auction", starting_bid: 30, current_bid: 42 })).toBe("Current bid $42");
    expect(itemPriceLabel({ id: ID, title: "Clock", type: "auction", starting_bid: 30, current_bid: null })).toBe("Starting bid $30");
  });
});

describe("buildListingRef / parseListingRef", () => {
  it("keeps the item, its title and its price", () => {
    const ref = buildListingRef({ id: ID, title: "  Mug  ", type: "fixed", price: 18.5 });
    expect(ref).toEqual({ listing_id: ID, title: "Mug", price_label: "$18.50" });
    expect(parseListingRef(ref)).toEqual(ref);
  });
  it("cuts very long titles", () => {
    expect(buildListingRef({ id: ID, title: "x".repeat(300), type: "fixed", price: 1 }).title).toHaveLength(120);
  });
  it("ignores malformed notes", () => {
    expect(parseListingRef(null)).toBeNull();
    expect(parseListingRef("text")).toBeNull();
    expect(parseListingRef({ listing_id: "not-an-id", title: "Mug" })).toBeNull();
    expect(parseListingRef({ listing_id: ID, title: "" })).toBeNull();
    expect(parseListingRef({ listing_id: ID, title: "Mug" })).toEqual({ listing_id: ID, title: "Mug", price_label: "" });
  });
});

describe("who can chat about an item", () => {
  it("needs a signed-in member who is not messaging themselves", () => {
    expect(canMessageAbout("buyer", "seller")).toBe(true);
    expect(canMessageAbout(null, "seller")).toBe(false);
    expect(canMessageAbout("seller", "seller")).toBe(false);
  });
  it("attaches an item only when one of the two people sells it", () => {
    expect(itemBelongsInChat("seller", "buyer", "seller")).toBe(true);
    expect(itemBelongsInChat("seller", "seller", "buyer")).toBe(true);
    expect(itemBelongsInChat("someone-else", "buyer", "seller")).toBe(false);
    expect(itemBelongsInChat("seller", "buyer", null)).toBe(false);
  });
});

describe("itemChatPath", () => {
  it("carries the item into the chat, and drops a bad id", () => {
    expect(itemChatPath("c1", ID)).toBe(`/messages/c1?item=${ID}`);
    expect(itemChatPath("c1", "junk")).toBe("/messages/c1");
    expect(itemChatPath("c1")).toBe("/messages/c1");
  });
});
