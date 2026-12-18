import { describe, expect, it } from "vitest";
import { MESSAGE_CONTACT_CHOICES, privateMessageError } from "./messageContacts";

describe("private-message choices", () => {
  it("offers the three requested audiences", () => {
    expect(MESSAGE_CONTACT_CHOICES.map(c => c.value)).toEqual(["following", "followers", "everyone"]);
  });
  it("explains a rejected existing-chat message", () => {
    expect(privateMessageError({ code: "42501", message: "row policy failure" })).toBe("This member is not accepting private messages from you.");
  });
  it("preserves useful unrelated errors", () => {
    expect(privateMessageError({ message: "File too large" })).toBe("File too large");
  });
});