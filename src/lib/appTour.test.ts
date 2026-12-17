import { describe, expect, it } from "vitest";
import { APP_TOUR_STEPS, clampTourIndex, needsWelcome } from "./appTour";

describe("app tour steps", () => {
  it("has unique steps with valid app routes and highlight targets", () => {
    expect(APP_TOUR_STEPS.length).toBeGreaterThan(10);
    expect(new Set(APP_TOUR_STEPS.map((step) => step.id)).size).toBe(APP_TOUR_STEPS.length);
    for (const step of APP_TOUR_STEPS) {
      expect(step.route.startsWith("/")).toBe(true);
      if (step.id !== "finish") expect(step.target).toBeTruthy();
    }
  });

  it("welcomes a new member once, and never an existing or signed-out one", () => {
    expect(needsWelcome({ welcomed_at: null })).toBe(true);
    expect(needsWelcome({ welcomed_at: "2026-12-17T22:00:00Z" })).toBe(false);
    expect(needsWelcome(null)).toBe(false);
  });

  it("keeps navigation between the first and last steps", () => {
    expect(clampTourIndex(-1)).toBe(0);
    expect(clampTourIndex(2)).toBe(2);
    expect(clampTourIndex(APP_TOUR_STEPS.length)).toBe(APP_TOUR_STEPS.length - 1);
  });
});
