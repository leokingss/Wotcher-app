import { describe, expect, it } from "vitest";
import { formatItemPrice, itemPhotos, mayHaveMore } from "./shopFeed";

describe("shop feed", () => {
  it("shows the main photo first, then the extras, without repeats or blanks", () => {
    expect(itemPhotos("a.jpg", ["b.jpg", "a.jpg", "", null, "c.jpg"])).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    expect(itemPhotos(null, null)).toEqual([]);
    expect(itemPhotos("a.jpg", undefined)).toEqual(["a.jpg"]);
  });
  it("offers more only after a full page", () => {
    expect(mayHaveMore(12)).toBe(true);
    expect(mayHaveMore(5)).toBe(false);
    expect(mayHaveMore(0)).toBe(false);
  });
  it("shows prices in dollars, with cents only when needed", () => {
    expect(formatItemPrice(25)).toBe("$25");
    expect(formatItemPrice(19.5)).toBe("$19.50");
    expect(formatItemPrice(null)).toBe("—");
  });
});
