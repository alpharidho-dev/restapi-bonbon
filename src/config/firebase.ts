import "dotenv/config";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from "firebase-admin/app";
import { getMessaging, type Messaging } from "firebase-admin/messaging";

/**
 * Inisialisasi Firebase Admin (lazy, sekali saja).
 *
 * Kredensial diambil dari salah satu sumber berikut, berurutan:
 * 1. `FIREBASE_SERVICE_ACCOUNT` — isi JSON service account, atau base64-nya
 *    (memudahkan deploy serverless tanpa menyertakan file).
 * 2. `FIREBASE_SERVICE_ACCOUNT_PATH` — path ke file JSON.
 * 3. `service-account.json` di root project (default).
 *
 * Bila tidak ada kredensial, proyek tetap berjalan dan fitur push dimatikan.
 * Inisialisasi tidak dilakukan saat modul diimpor supaya test tidak menyentuh
 * file kredensial / jaringan.
 */
let firebaseApp: App | null = null;
let firebaseDisabled = false;

function readServiceAccount(): ServiceAccount | null {
  const inline = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();

  if (inline) {
    const json = inline.startsWith("{")
      ? inline
      : Buffer.from(inline, "base64").toString("utf8");
    return JSON.parse(json) as ServiceAccount;
  }

  const path = resolve(
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH ?? "service-account.json",
  );

  if (!existsSync(path)) return null;

  return JSON.parse(readFileSync(path, "utf8")) as ServiceAccount;
}

function getFirebaseApp(): App | null {
  if (firebaseApp) return firebaseApp;
  if (firebaseDisabled) return null;

  // `initializeApp` global hanya boleh sekali; hormati instance yang ada.
  const [existing] = getApps();
  if (existing) {
    firebaseApp = existing;
    return firebaseApp;
  }

  try {
    const credentials = readServiceAccount();
    if (!credentials) {
      firebaseDisabled = true;
      console.warn(
        "Firebase Admin dinonaktifkan: service account tidak ditemukan. " +
          "Set FIREBASE_SERVICE_ACCOUNT (JSON/base64) atau sediakan service-account.json.",
      );
      return null;
    }

    firebaseApp = initializeApp({ credential: cert(credentials) });
    return firebaseApp;
  } catch (error) {
    firebaseDisabled = true;
    console.error("Firebase Admin initialization failed:", error);
    return null;
  }
}

/** Instance Messaging, atau `null` bila Firebase belum dikonfigurasi. */
export function getFirebaseMessaging(): Messaging | null {
  const app = getFirebaseApp();
  return app ? getMessaging(app) : null;
}
