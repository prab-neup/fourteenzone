import { z } from "zod";

// Mirrors the backend's PHONE_RE so users get the same answer before and after submitting.
export const phoneSchema = z.string().trim().regex(/^\+?[0-9\s\-()]{7,20}$/, "Enter a valid phone number");
