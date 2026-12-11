import { and, desc, eq, gt } from "drizzle-orm";
import { db } from "../config/db.js";
import { notifications, users } from "../config/schema.js";
import { sendPushNotification } from "./push.js";

/**
 * Tipe notifikasi. Disimpan mentah di kolom `notifications.type` supaya FE bisa
 * memfilter/menghitung per tipe tanpa parsing judul.
 */
export type NotificationType =
  | "DEBT_NEW"
  | "DEBT_APPROVED"
  | "DEBT_REJECTED"
  | "PAYMENT_CLAIMED"
  | "PAYMENT_VERIFIED"
  | "DISPUTE_OPENED"
  | "DISPUTE_RESOLVED";

export interface CreateNotificationInput {
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  /** Bon yang memicu notifikasi, dipakai FE untuk membuka detail bon. */
  debtId?: string;
}

/** Baris notifikasi yang sedang menampung batch. */
export interface NotificationBatchRow {
  id: string;
  message: string;
}

/**
 * Akses data yang dibutuhkan batching. Dipisah dari `createNotification` agar
 * perilaku batching bisa diuji tanpa database sungguhan.
 */
export interface NotificationStore {
  /** Notifikasi unread bertipe sama yang dibuat setelah `since`, terbaru dulu. */
  findRecentUnread(
    userId: string,
    type: NotificationType,
    since: Date,
  ): Promise<NotificationBatchRow | null>;
  updateBatched(
    id: string,
    patch: {
      title: string;
      message: string;
      createdAt: Date;
      debtId?: string;
    },
  ): Promise<void>;
  insert(row: {
    userId: string;
    title: string;
    message: string;
    type: NotificationType;
    debtId?: string;
    createdAt: Date;
  }): Promise<void>;
  /** Token FCM user, atau `null` bila perangkat belum terdaftar. */
  findFcmToken?(userId: string): Promise<string | null>;
}

/** Pengirim push yang bisa diganti saat test. */
export type PushSender = (input: {
  token: string;
  title: string;
  message: string;
  type: NotificationType;
  debtId?: string;
}) => Promise<void>;

/** Jendela batching SRS 3.4: maksimal 1 notifikasi per 10 menit untuk tipe sama. */
export const NOTIFICATION_BATCH_WINDOW_MS = 10 * 60 * 1000;

/** Batas waktu ke belakang untuk mencari baris batch yang masih berlaku. */
export function batchWindowStart(now: Date = new Date()): Date {
  return new Date(now.getTime() - NOTIFICATION_BATCH_WINDOW_MS);
}

/**
 * Gabungkan notifikasi baru ke baris batch yang sudah ada.
 *
 * Format pesan: `[N] <message>` dengan N = jumlah kejadian dalam batch. Baris
 * lama yang belum punya prefiks (data sebelum fitur ini) dihitung sebagai 1.
 */
export function mergeBatchedMessage(
  previousMessage: string,
  message: string,
): { count: number; message: string } {
  const match = /^\[(\d+)\]\s/.exec(previousMessage);
  const previousCount = match ? Number(match[1]) : 1;
  const count = previousCount + 1;

  return { count, message: `[${count}] ${message}` };
}

const drizzleNotificationStore: NotificationStore = {
  async findRecentUnread(userId, type, since) {
    const [row] = await db
      .select({ id: notifications.id, message: notifications.message })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, userId),
          eq(notifications.type, type),
          eq(notifications.isRead, false),
          gt(notifications.createdAt, since),
        ),
      )
      .orderBy(desc(notifications.createdAt))
      .limit(1);

    return row ?? null;
  },

  async updateBatched(id, patch) {
    await db.update(notifications).set(patch).where(eq(notifications.id, id));
  },

  async insert(row) {
    await db.insert(notifications).values(row);
  },

  async findFcmToken(userId) {
    const [row] = await db
      .select({ fcmToken: users.fcmToken })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    const token = row?.fcmToken?.trim();
    return token ? token : null;
  },
};

/**
 * Membuat notifikasi untuk seorang user, dengan batching per tipe (SRS 3.4).
 *
 * Bila sudah ada notifikasi unread bertipe sama dalam 10 menit terakhir, baris
 * itu yang di-update (pesan diberi prefiks jumlah kejadian + `created_at`
 * dimajukan agar naik ke atas daftar). Selain itu, baris baru di-insert.
 *
 * Setelah baris tersimpan (insert maupun update batch), push FCM dikirim ke
 * token perangkat user bila ada. Push bersifat best-effort: kegagalan FCM
 * tidak memengaruhi notifikasi di database maupun proses bisnis pemanggil.
 *
 * Sengaja tidak melempar error: notifikasi adalah efek samping, sehingga
 * kegagalannya tidak boleh menggagalkan (atau ikut me-rollback) proses bisnis
 * utama seperti approve bon, verifikasi pembayaran, atau putusan banding.
 */
export async function createNotification(
  { userId, title, message, type, debtId }: CreateNotificationInput,
  store: NotificationStore = drizzleNotificationStore,
  sendPush: PushSender = sendPushNotification,
): Promise<void> {
  try {
    const now = new Date();
    const existing = await store.findRecentUnread(
      userId,
      type,
      batchWindowStart(now),
    );

    if (existing) {
      const merged = mergeBatchedMessage(existing.message, message);

      await store.updateBatched(existing.id, {
        title,
        message: merged.message,
        createdAt: now,
        ...(debtId ? { debtId } : {}),
      });
    } else {
      await store.insert({
        userId,
        title,
        message,
        type,
        debtId,
        createdAt: now,
      });
    }
  } catch (error) {
    console.error("Create notification failed:", {
      userId,
      type,
      debtId,
      error,
    });
    // Tanpa baris di database, tidak ada gunanya mengirim push.
    return;
  }

  try {
    const token = await store.findFcmToken?.(userId);
    if (!token) return;

    await sendPush({ token, title, message, type, debtId });
  } catch (error) {
    console.error("Send push notification failed:", {
      userId,
      type,
      debtId,
      error,
    });
  }
}
