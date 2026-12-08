import { db } from "../config/db.js";
import { notifications } from "../config/schema.js";

/**
 * Membuat notifikasi untuk seorang user.
 *
 * Sengaja tidak melempar error: notifikasi adalah efek samping, sehingga
 * kegagalannya tidak boleh menggagalkan (atau ikut me-rollback) proses bisnis
 * utama seperti approve bon, verifikasi pembayaran, atau putusan banding.
 */
export async function createNotification(
  userId: string,
  title: string,
  message: string,
): Promise<void> {
  try {
    await db.insert(notifications).values({ userId, title, message });
  } catch (error) {
    console.error("Create notification failed:", error);
  }
}
