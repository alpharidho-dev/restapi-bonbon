import { z } from "zod";

export const createDebtSchema = z.object({
  storeId: z.string().trim().uuid("Store ID must be a valid UUID"),
  amount: z
    .number()
    .min(1, "Amount must be at least 1")
    .max(5000000, "Amount must not exceed 5000000"),
  description: z
    .string()
    .trim()
    .max(255, "Description must not exceed 255 characters")
    .optional(),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Due date must use YYYY-MM-DD format")
    .optional(),
});

export const rejectDebtSchema = z.object({
  rejection_reason: z
    .string()
    .trim()
    .min(5, "Rejection reason must be at least 5 characters")
    .max(500, "Rejection reason must not exceed 500 characters"),
});

// Mencegah error Postgres (invalid input syntax for type uuid) saat :id asal-asalan.
export const debtIdParamSchema = z.object({
  id: z.string().uuid("Debt ID must be a valid UUID"),
});

export type CreateDebtInput = z.infer<typeof createDebtSchema>;
export type RejectDebtInput = z.infer<typeof rejectDebtSchema>;
