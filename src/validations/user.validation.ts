import { z } from "zod";

export const updateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Name must be at least 3 characters")
    .max(100, "Name must be at most 100 characters")
    .optional(),
  phone: z
    .string()
    .trim()
    .min(10, "Phone must be at least 10 characters")
    .max(20, "Phone must be at most 20 characters")
    .optional(),
  // Izin berbagi data (customer).
  consentNetwork: z.boolean().optional(),
  // Nomor HP ahli waris (owner). String kosong berarti menghapus nomor.
  heirPhone: z.string().trim().max(20, "Heir phone must be at most 20 characters").optional(),
});

export const fcmTokenSchema = z.object({
  // Token FCM/FID dari firebase_messaging; panjang wajar < 255 karakter.
  fcmToken: z
    .string()
    .trim()
    .min(1, "FCM token is required")
    .max(255, "FCM token must be at most 255 characters"),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type FcmTokenInput = z.infer<typeof fcmTokenSchema>;
