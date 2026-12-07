import { z } from "zod";

// Mencegah error Postgres (invalid input syntax for type uuid) saat :id asal-asalan.
export const notificationIdParamSchema = z.object({
  id: z.string().uuid("Notification ID must be a valid UUID"),
});
