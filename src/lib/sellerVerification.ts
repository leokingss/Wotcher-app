// Rules for seller verification: what a member must send and where their review stands.
import { z } from "zod";

export const SELLER_MIN_AGE = 18;

/** Whole years between a date of birth and today. */
export const ageOn = (dob: string, now: Date = new Date()): number => {
  const d = new Date(dob + "T00:00:00");
  if (Number.isNaN(d.getTime())) return -1;
  let age = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) age -= 1;
  return age;
};

const required = (label: string, max = 120) => z.string().trim().min(1, `Enter your ${label}`).max(max, `${label} is too long`);

/** The details sent with the documents. The database checks the same things. */
export const sellerVerificationSchema = z.object({
  legal_name: z.string().trim().min(2, "Enter your legal name").max(100, "Name is too long"),
  date_of_birth: z.string().refine((v) => ageOn(v) >= SELLER_MIN_AGE, `Sellers must be ${SELLER_MIN_AGE} or older`),
  address_line1: required("address"),
  address_line2: z.string().trim().max(120).optional(),
  city: required("city", 80),
  region: z.string().trim().max(80).optional(),
  postal_code: required("postal code", 20),
  country: required("country", 60),
  phone: z.string().trim().min(6, "Enter a phone number").max(30, "Phone number is too long")
    .regex(/^\+?[0-9 ()\-.]+$/, "Phone can only contain digits, spaces and + ( ) - ."),
});
export type SellerVerificationDetails = z.infer<typeof sellerVerificationSchema>;

export type SellerVerificationState = "none" | "pending" | "approved" | "rejected" | "revoked";

export const sellerVerificationState = (row: { status: string } | null | undefined): SellerVerificationState => {
  if (!row) return "none";
  return row.status === "approved" || row.status === "rejected" || row.status === "revoked" ? row.status : "pending";
};

export const SELLER_VERIFICATION_COPY: Record<SellerVerificationState, { label: string; detail: string; action: string | null }> = {
  none: { label: "Not submitted", detail: "Send your ID and proof of address to start selling.", action: "Get verified to sell" },
  pending: { label: "Waiting for review", detail: "Our team is checking your documents. You can list items once you're approved.", action: null },
  approved: { label: "Approved seller", detail: "You can list items for sale and run auctions.", action: null },
  rejected: { label: "Not approved", detail: "Your documents weren't accepted. You can send them again.", action: "Submit again" },
  revoked: { label: "Approval withdrawn", detail: "Your approval was withdrawn. You can send your documents again for review.", action: "Submit again" },
};

/** The largest document a member may upload. */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const documentProblem = (file: { size: number; type: string } | undefined, label: string, isRequired: boolean): string | null => {
  if (!file) return isRequired ? `Add your ${label}` : null;
  if (!(file.type.startsWith("image/") || file.type === "application/pdf")) return `${label} must be a photo or a PDF`;
  if (file.size > MAX_DOCUMENT_BYTES) return `${label} must be 10 MB or smaller`;
  return null;
};
