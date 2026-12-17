import { describe, expect, it } from "vitest";
import { ageOn, documentProblem, sellerVerificationSchema, sellerVerificationState } from "./sellerVerification";

const NOW = new Date("2026-12-17T12:00:00");
const good = {
  legal_name: "Lee Kings", date_of_birth: "1990-05-05", address_line1: "1 Test Lane", city: "Testville",
  postal_code: "TE5 7ST", country: "GB", phone: "+44 7700 900123",
};

describe("ageOn", () => {
  it("counts whole years, turning over on the birthday", () => {
    expect(ageOn("2008-12-17", NOW)).toBe(18);
    expect(ageOn("2008-12-18", NOW)).toBe(17);
    expect(ageOn("not a date", NOW)).toBe(-1);
  });
});

describe("sellerVerificationSchema", () => {
  it("accepts complete details", () => {
    expect(sellerVerificationSchema.safeParse(good).success).toBe(true);
  });
  it("refuses sellers under 18", () => {
    const y = new Date().getFullYear() - 10;
    const r = sellerVerificationSchema.safeParse({ ...good, date_of_birth: `${y}-01-01` });
    expect(r.success).toBe(false);
  });
  it("needs a name, an address and a real phone number", () => {
    expect(sellerVerificationSchema.safeParse({ ...good, legal_name: "L" }).success).toBe(false);
    expect(sellerVerificationSchema.safeParse({ ...good, address_line1: "  " }).success).toBe(false);
    expect(sellerVerificationSchema.safeParse({ ...good, phone: "call me" }).success).toBe(false);
  });
});

describe("sellerVerificationState", () => {
  it("is none until something is sent, and only an approved row counts as approved", () => {
    expect(sellerVerificationState(null)).toBe("none");
    expect(sellerVerificationState({ status: "pending" })).toBe("pending");
    expect(sellerVerificationState({ status: "approved" })).toBe("approved");
    expect(sellerVerificationState({ status: "rejected" })).toBe("rejected");
    expect(sellerVerificationState({ status: "anything-else" })).toBe("pending");
  });
});

describe("documentProblem", () => {
  it("requires the required documents only", () => {
    expect(documentProblem(undefined, "ID", true)).toBe("Add your ID");
    expect(documentProblem(undefined, "back of ID", false)).toBeNull();
  });
  it("accepts photos and PDFs up to 10 MB", () => {
    expect(documentProblem({ size: 1000, type: "image/png" }, "ID", true)).toBeNull();
    expect(documentProblem({ size: 1000, type: "application/pdf" }, "ID", true)).toBeNull();
    expect(documentProblem({ size: 1000, type: "application/zip" }, "ID", true)).toMatch(/photo or a PDF/);
    expect(documentProblem({ size: 11 * 1024 * 1024, type: "image/png" }, "ID", true)).toMatch(/10 MB/);
  });
});
