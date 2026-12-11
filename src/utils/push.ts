import { getFirebaseMessaging } from "../config/firebase.js";

export interface PushNotificationInput {
  token: string;
  title: string;
  message: string;
  /** Tipe notifikasi, dikirim sebagai string agar tidak ada import melingkar. */
  type: string;
  debtId?: string;
}

/**
 * Kirim satu push notification ke perangkat pemilik token.
 *
 * FE memakai `data.debtId` untuk membuka detail bon, sedangkan `data.type`
 * memudahkan filter/ikon di sisi klien. Nilai `data` FCM wajib string.
 *
 * Tidak menelan error: pemanggil (createNotification) yang memutuskan push
 * bersifat best-effort. Bila Firebase belum dikonfigurasi, fungsi ini no-op.
 */
export async function sendPushNotification({
  token,
  title,
  message,
  type,
  debtId,
}: PushNotificationInput): Promise<void> {
  const messaging = getFirebaseMessaging();
  if (!messaging) return;

  await messaging.send({
    token,
    notification: { title, body: message },
    data: { debtId: debtId ?? "", type },
  });
}
