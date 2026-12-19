import { describe, expect, it } from "vitest";
import {
  INVITE_ALLOWANCE, daysLeft, gateMessage, inviteError, inviteLink, inviteMessage, inviteView,
  isSignupRefused, parseGateStatus, placesLeft, reservesPlace, textMessageLink, whatsappLink,
} from "./invitations";

const NOW = new Date("2026-12-19T12:00:00Z").getTime();
const later = "2027-01-10T12:00:00Z";
const earlier = "2026-12-01T12:00:00Z";

describe("invitation places", () => {
  it("gives every member 17 invitations", () => {
    expect(INVITE_ALLOWANCE).toBe(17);
    expect(placesLeft(INVITE_ALLOWANCE, [], NOW)).toBe(17);
  });

  it("reserves a place for a waiting invitation and uses one for a friend who joined", () => {
    const invites = [
      { status: "pending" as const, expires_at: later },
      { status: "claimed" as const, expires_at: later },
      { status: "used" as const, expires_at: earlier },
    ];
    expect(placesLeft(17, invites, NOW)).toBe(14);
  });

  it("gives the place back when an invitation is cancelled or expires", () => {
    const invites = [
      { status: "revoked" as const, expires_at: later },
      { status: "expired" as const, expires_at: earlier },
      { status: "pending" as const, expires_at: earlier },
    ];
    expect(placesLeft(17, invites, NOW)).toBe(17);
  });

  it("never goes below zero", () => {
    const invites = Array.from({ length: 20 }, () => ({ status: "used" as const, expires_at: later }));
    expect(placesLeft(17, invites, NOW)).toBe(0);
  });
});

describe("invitation status", () => {
  it("names each state for the member who sent it", () => {
    expect(inviteView({ status: "pending", expires_at: later }, NOW)).toBe("pending");
    expect(inviteView({ status: "claimed", expires_at: later }, NOW)).toBe("started");
    expect(inviteView({ status: "used", expires_at: earlier }, NOW)).toBe("joined");
    expect(inviteView({ status: "revoked", expires_at: later }, NOW)).toBe("cancelled");
    expect(inviteView({ status: "claimed", expires_at: earlier }, NOW)).toBe("expired");
  });

  it("only waiting invitations can still be shared or cancelled", () => {
    expect(reservesPlace({ status: "pending", expires_at: later }, NOW)).toBe(true);
    expect(reservesPlace({ status: "used", expires_at: later }, NOW)).toBe(false);
    expect(reservesPlace({ status: "pending", expires_at: earlier }, NOW)).toBe(false);
  });

  it("counts whole days until expiry", () => {
    expect(daysLeft("2026-12-20T12:00:00Z", NOW)).toBe(1);
    expect(daysLeft("2026-12-21T13:00:00Z", NOW)).toBe(3);
    expect(daysLeft(earlier, NOW)).toBe(0);
  });
});

describe("sharing an invitation", () => {
  const link = inviteLink("https://wotcher.app", "ABCD 12");

  it("builds a single join link carrying the code", () => {
    expect(link).toBe("https://wotcher.app/join?invite=ABCD%2012");
  });

  it("opens WhatsApp and text messages with the link in the message", () => {
    const message = inviteMessage(link);
    expect(message).toContain(link);
    expect(decodeURIComponent(whatsappLink(message).split("text=")[1])).toBe(message);
    expect(textMessageLink(message).startsWith("sms:?&body=")).toBe(true);
    expect(decodeURIComponent(textMessageLink(message).split("body=")[1])).toBe(message);
  });
});

describe("refusals", () => {
  it("explains running out of invitations", () => {
    expect(inviteError("no invites remaining")).toMatch(/no invitations left/i);
    expect(inviteError("an active invite already exists for that email")).toMatch(/already have/i);
  });

  it("reads the launch status and words it for an invited person", () => {
    expect(parseGateStatus("paused")).toBe("paused");
    expect(parseGateStatus("full")).toBe("full");
    expect(parseGateStatus(undefined)).toBe("open");
    expect(gateMessage("open")).toBe("");
    expect(gateMessage("paused")).toMatch(/isn't admitting/);
    expect(gateMessage("full")).toMatch(/full/);
  });

  it("recognises an account refused for having no invitation", () => {
    expect(isSignupRefused("Database error saving new user")).toBe(true);
    expect(isSignupRefused("Invalid login credentials")).toBe(false);
  });
});
