import { z } from "zod";

export const registerSchema = z.object({
  // Optional: jika tidak diisi, controller mengambil prefix email sebelum "@".
  name: z.string().trim().min(3, "Name must be at least 3 characters").optional(),
  email: z.string().trim().email("Invalid email format"),
  phone: z.string().trim().min(10, "Phone must be at least 10 characters"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  hasStore: z.boolean().optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Invalid email format"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
