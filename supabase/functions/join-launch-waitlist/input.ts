import { z } from "npm:zod@3.25.76";
export const input = z.object({ email: z.string().trim().email().max(254).transform(v => v.toLowerCase()), consent: z.literal(true), trap: z.string().max(500).optional() });
