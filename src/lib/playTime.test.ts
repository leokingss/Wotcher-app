import { createPlayClock, MAX_PLAY_TIME_CHUNK } from "./playTime";

describe("play clock", () => {
  it("counts the seconds between start and stop", () => {
    const clock = createPlayClock();
    clock.start(1_000);
    clock.stop(13_500);
    expect(clock.take(20_000)).toBe(12.5);
  });

  it("leaves out time spent paused", () => {
    const clock = createPlayClock();
    clock.start(0);
    clock.stop(10_000);
    clock.start(60_000);
    clock.stop(65_000);
    expect(clock.take(65_000)).toBe(15);
  });

  it("reports each second only once while it keeps playing", () => {
    const clock = createPlayClock();
    clock.start(0);
    expect(clock.take(15_000)).toBe(15);
    expect(clock.take(30_000)).toBe(15);
    expect(clock.running()).toBe(true);
  });

  it("never reports more than the backend accepts at once", () => {
    const clock = createPlayClock();
    clock.start(0);
    expect(clock.take(10 * 60_000)).toBe(MAX_PLAY_TIME_CHUNK);
  });

  it("reports nothing when nothing played", () => {
    expect(createPlayClock().take(5_000)).toBe(0);
  });
});
