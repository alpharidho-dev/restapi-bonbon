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

export type CreateDebtInput = z.infer<typeof createDebtSchema>;
