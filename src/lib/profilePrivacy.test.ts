import { describe, it, expect } from "vitest";
import { canViewProfileContent, followButtonLabel } from "./profilePrivacy";

describe("canViewProfileContent", () => {
  it("shows everything on a public profile, even to people who don't follow it", () => {
    expect(canViewProfileContent({ isPrivate: false, isOwner: false, followState: "none" })).toBe(true);
  });

  it("hides a private profile's content from people who don't follow it", () => {
    expect(canViewProfileContent({ isPrivate: true, isOwner: false, followState: "none" })).toBe(false);
  });

  it("keeps a private profile hidden while a follow request is still waiting", () => {
    expect(canViewProfileContent({ isPrivate: true, isOwner: false, followState: "pending" })).toBe(false);
  });

  it("shows a private profile to approved followers and to its owner", () => {
    expect(canViewProfileContent({ isPrivate: true, isOwner: false, followState: "accepted" })).toBe(true);
    expect(canViewProfileContent({ isPrivate: true, isOwner: true, followState: "none" })).toBe(true);
  });
});

describe("followButtonLabel", () => {
  it("says Requested while a request waits and Following once approved", () => {
    expect(followButtonLabel("pending")).toBe("Requested");
    expect(followButtonLabel("accepted")).toBe("Following");
  });
});
