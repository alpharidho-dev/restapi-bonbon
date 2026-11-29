import { z } from "zod";

export const createDisputeSchema = z.object({
  debtId: z.string().uuid("Debt ID must be a valid UUID"),
  reason: z
    .string()
    .trim()
    .min(5, "Reason must be at least 5 characters")
    .max(1000, "Reason must not exceed 1000 characters"),
});

export const resolveDisputeSchema = z.object({
  // Status dispute di database hanya OPEN/IN_REVIEW/RESOLVED, jadi pemenang
  // dikirim terpisah dan dipakai untuk menentukan status bon.
  winner: z.enum(["CUSTOMER", "OWNER"], {
    message: "Winner must be CUSTOMER or OWNER",
  }),
  resolution_note: z
    .string()
    .trim()
    .min(5, "Resolution note must be at least 5 characters")
    .max(1000, "Resolution note must not exceed 1000 characters"),
});

// Mencegah error Postgres (invalid input syntax for type uuid) saat :id asal-asalan.
export const disputeIdParamSchema = z.object({
  id: z.string().uuid("Dispute ID must be a valid UUID"),
});

export type CreateDisputeInput = z.infer<typeof createDisputeSchema>;
export type ResolveDisputeInput = z.infer<typeof resolveDisputeSchema>;
