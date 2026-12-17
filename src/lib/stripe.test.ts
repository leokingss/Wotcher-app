import { describe, expect, it } from "vitest";
import { stripeEnvFromToken } from "./stripe";

describe("payments mode", () => {
  it("is off when payments are not connected", () => {
    expect(stripeEnvFromToken(undefined)).toBeNull();
    expect(stripeEnvFromToken("")).toBeNull();
    expect(stripeEnvFromToken("something-else")).toBeNull();
  });
  it("is test mode for a test token and live for a live token", () => {
    expect(stripeEnvFromToken("pk_test_abc")).toBe("sandbox");
    expect(stripeEnvFromToken("pk_live_abc")).toBe("live");
  });
});
