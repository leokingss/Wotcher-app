import { describe, expect, it } from "vitest";
import { uploadSizeError } from "@/lib/uploadLimits";

const MB = 1024 * 1024;
const file = (type: string, mb: number) => ({ name: "clip", type, size: mb * MB });

describe("upload size limits", () => {
  it("allows photos up to 15 MB and refuses larger ones", () => {
    expect(uploadSizeError(file("image/jpeg", 15))).toBeNull();
    expect(uploadSizeError(file("image/jpeg", 16))).toBe("clip is 16 MB. Photos can be up to 15 MB.");
  });
  it("allows videos up to 80 MB and refuses larger ones", () => {
    expect(uploadSizeError(file("video/mp4", 80))).toBeNull();
    expect(uploadSizeError(file("video/mp4", 90))).toBe("clip is 90 MB. Videos can be up to 80 MB.");
  });
  it("allows songs up to 50 MB and refuses larger ones", () => {
    expect(uploadSizeError(file("audio/mpeg", 50))).toBeNull();
    expect(uploadSizeError(file("audio/mpeg", 51))).toContain("Songs can be up to 50 MB");
  });
  it("refuses files that are not media", () => {
    expect(uploadSizeError(file("application/pdf", 1))).toContain("isn't a photo, video or song");
  });
});
