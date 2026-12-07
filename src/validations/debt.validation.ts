import { z } from "zod";

export const createDebtSchema = z.object({
  qrCodeToken: z
    .string()
    .trim()
    .min(1, "QR code token is required")
    .max(100, "QR code token must not exceed 100 characters"),
  amount: z
    .number()
    .min(1, "Amount must be at least 1")
    .max(5000000, "Amount must not exceed 5000000"),
  description: z
    .string()
    .trim()
    .max(255, "Description must not exceed 255 characters")
    .optional(),
  // URL hasil POST /api/upload; opsional karena foto bukti tidak wajib.
  proofImageUrl: z
    .string()
    .trim()
    .url("Proof image URL must be a valid URL")
    .max(255, "Proof image URL must not exceed 255 characters")
    .optional(),
  dueDate: z.iso
    .date("Format must be YYYY-MM-DD and a valid date")
    .optional(),
});

export const rejectDebtSchema = z.object({
  rejection_reason: z
    .string()
    .trim()
    .min(5, "Rejection reason must be at least 5 characters")
    .max(500, "Rejection reason must not exceed 500 characters"),
});

// SRS 3.3.6: owner wajib menetapkan due date saat menyetujui bon. Rentang
// 7-90 hari divalidasi di controller karena bergantung pada tanggal hari ini.
export const approveDebtSchema = z.object({
  dueDate: z.iso.date("Due date must be a valid YYYY-MM-DD date"),
});

export const claimPaymentSchema = z.object({
  payment_method: z.enum(["TRANSFER", "CASH"], {
    message: "Payment method must be TRANSFER or CASH",
  }),
  proof_image_url: z
    .string()
    .trim()
    .url("Proof image URL must be a valid URL")
    .max(255, "Proof image URL must not exceed 255 characters"),
  note: z
    .string()
    .trim()
    .max(255, "Note must not exceed 255 characters")
    .optional(),
});

export const verifyPaymentSchema = z
  .object({
    action: z.enum(["APPROVE", "REJECT"], {
      message: "Action must be APPROVE or REJECT",
    }),
    reason: z
      .string()
      .trim()
      .max(500, "Reason must not exceed 500 characters")
      .optional(),
  })
  .superRefine((data, ctx) => {
    // Alasan hanya berguna saat klaim ditolak, tetapi wajib diisi di kasus itu
    // agar customer tahu kenapa bukti pembayarannya tidak sah.
    if (data.action === "REJECT" && !data.reason) {
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: "Reason is required when action is REJECT",
      });
    }
  });

export const partialPaymentSchema = z.object({
  amount: z.number().min(1, "Amount must be at least 1"),
  note: z
    .string()
    .trim()
    .max(255, "Note must not exceed 255 characters")
    .optional(),
});

// Mencegah error Postgres (invalid input syntax for type uuid) saat :id asal-asalan.
export const debtIdParamSchema = z.object({
  id: z.string().uuid("Debt ID must be a valid UUID"),
});

export type CreateDebtInput = z.infer<typeof createDebtSchema>;
export type ApproveDebtInput = z.infer<typeof approveDebtSchema>;
export type RejectDebtInput = z.infer<typeof rejectDebtSchema>;
export type ClaimPaymentInput = z.infer<typeof claimPaymentSchema>;
export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;
export type PartialPaymentInput = z.infer<typeof partialPaymentSchema>;
