import { z } from "zod";

export const createStoreSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Name must be at least 3 characters")
    .max(150, "Name must be at most 150 characters"),
});

export type CreateStoreInput = z.infer<typeof createStoreSchema>;
