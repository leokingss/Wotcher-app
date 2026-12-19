import { MAX_EVENT_ITEMS, eventPhase, eventStartLabel, eventStartProblem, eventTitle, toggleEventItem } from "./liveEvents";

const NOW = new Date("2026-12-19T12:00:00Z").getTime();

describe("live events", () => {
  it("tells an upcoming event from one whose time has come, a live one and an ended one", () => {
    expect(eventPhase("scheduled", "2026-12-19T13:00:00Z", NOW)).toBe("upcoming");
    expect(eventPhase("scheduled", "2026-12-19T11:59:00Z", NOW)).toBe("due");
    expect(eventPhase("live", "2026-12-19T13:00:00Z", NOW)).toBe("live");
    expect(eventPhase("ended", "2026-12-19T11:00:00Z", NOW)).toBe("ended");
  });

  it("says how long until the event starts", () => {
    expect(eventStartLabel("2026-12-19T12:25:00Z", NOW)).toBe("Starts in 25 min");
    expect(eventStartLabel("2026-12-19T14:05:00Z", NOW)).toBe("Starts in 2 h 5 min");
    expect(eventStartLabel("2026-12-21T15:00:00Z", NOW)).toBe("Starts in 2 d 3 h");
    expect(eventStartLabel("2026-12-19T11:00:00Z", NOW)).toBe("Starting any moment");
  });

  it("accepts a start only in the future and within 30 days", () => {
    expect(eventStartProblem("2026-12-19T13:00:00Z", NOW)).toBeNull();
    expect(eventStartProblem("2026-12-19T11:00:00Z", NOW)).toMatch(/future/);
    expect(eventStartProblem("2027-02-01T12:00:00Z", NOW)).toMatch(/30 days/);
    expect(eventStartProblem("", NOW)).toMatch(/date and time/);
  });

  it("names the event from what the host typed, else from the post", () => {
    expect(eventTitle("  Record  fair  ", "My new vinyl")).toBe("Record fair");
    expect(eventTitle("", "My new vinyl")).toBe("My new vinyl");
    expect(eventTitle("", null)).toBe("Live event");
    expect(eventTitle("", "x".repeat(200))).toHaveLength(80);
  });

  it("features at most 12 items", () => {
    const full = Array.from({ length: MAX_EVENT_ITEMS }, (_, i) => `item-${i}`);
    expect(toggleEventItem(full, "one-more")).toEqual(full);
    expect(toggleEventItem(full, "item-0")).toHaveLength(MAX_EVENT_ITEMS - 1);
    expect(toggleEventItem(["a"], "b")).toEqual(["a", "b"]);
  });
});
