import { z } from "zod";

// :id dipakai untuk user (suspend) maupun bon (AML), keduanya UUID.
export const idParamSchema = z.object({
  id: z.string().uuid("ID must be a valid UUID"),
});

// account_actions.reason NOT NULL, jadi alasan suspend wajib dikirim CS.
export const suspendUserSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "Reason must be at least 5 characters")
    .max(1000, "Reason must not exceed 1000 characters"),
});

export const amlDecisionSchema = z.object({
  decision: z.enum(["SAFE", "MONEY_LAUNDERING"], {
    message: "Decision must be SAFE or MONEY_LAUNDERING",
  }),
  note: z
    .string()
    .trim()
    .max(1000, "Note must not exceed 1000 characters")
    .optional(),
});

export type SuspendUserInput = z.infer<typeof suspendUserSchema>;
export type AmlDecisionInput = z.infer<typeof amlDecisionSchema>;
