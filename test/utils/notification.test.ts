import assert from "node:assert/strict";
import test, { mock } from "node:test";
import {
  createNotification,
  NOTIFICATION_BATCH_WINDOW_MS,
  type CreateNotificationInput,
  type NotificationBatchRow,
  type NotificationStore,
  type NotificationType,
  type PushSender,
} from "../../src/utils/notification.js";

interface StoredNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: string;
  debtId?: string;
  isRead: boolean;
  createdAt: Date;
}

/** Store in-memory dengan semantik filter yang sama seperti query Drizzle. */
class MemoryNotificationStore implements NotificationStore {
  rows: StoredNotification[] = [];
  fcmToken: string | null = null;
  failNextWrite = false;
  private nextId = 1;

  async findRecentUnread(
    userId: string,
    type: NotificationType,
    since: Date,
  ): Promise<NotificationBatchRow | null> {
    const candidates = this.rows
      .filter(
        (row) =>
          row.userId === userId &&
          row.type === type &&
          !row.isRead &&
          row.createdAt > since,
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const row = candidates[0];
    return row ? { id: row.id, message: row.message } : null;
  }

  async updateBatched(
    id: string,
    patch: {
      title: string;
      message: string;
      createdAt: Date;
      debtId?: string;
    },
  ): Promise<void> {
    if (this.failNextWrite) {
      this.failNextWrite = false;
      throw new Error("update failed");
    }

    const row = this.rows.find((item) => item.id === id);
    if (!row) throw new Error(`row ${id} not found`);

    row.title = patch.title;
    row.message = patch.message;
    row.createdAt = patch.createdAt;
    if (patch.debtId) row.debtId = patch.debtId;
  }

  async findFcmToken(userId: string): Promise<string | null> {
    // Token hanya dimiliki user-1 pada data uji.
    return userId === "user-1" ? this.fcmToken : null;
  }

  async insert(row: {
    userId: string;
    title: string;
    message: string;
    type: NotificationType;
    debtId?: string;
    createdAt: Date;
  }): Promise<void> {
    if (this.failNextWrite) {
      this.failNextWrite = false;
      throw new Error("insert failed");
    }

    this.rows.push({
      id: `notif-${this.nextId++}`,
      userId: row.userId,
      title: row.title,
      message: row.message,
      type: row.type,
      debtId: row.debtId,
      isRead: false,
      createdAt: row.createdAt,
    });
  }
}

const BASE_TIME = new Date("2026-12-12T08:00:00.000Z");

function enableClock(): void {
  mock.timers.enable({ apis: ["Date"], now: BASE_TIME });
}

function notify(
  store: NotificationStore,
  overrides: Partial<CreateNotificationInput> = {},
  sendPush?: PushSender,
): Promise<void> {
  return createNotification(
    {
      userId: "user-1",
      title: "Bon Baru Masuk",
      message: "Bon baru masuk dan menunggu persetujuan Anda",
      type: "DEBT_NEW",
      debtId: "debt-1",
      ...overrides,
    },
    store,
    sendPush,
  );
}

test("3 notifikasi tipe sama dalam 10 menit hanya menghasilkan 1 baris", async () => {
  enableClock();
  try {
    const store = new MemoryNotificationStore();

    await notify(store);
    mock.timers.tick(60_000);
    await notify(store);
    mock.timers.tick(60_000);
    await notify(store);

    assert.equal(store.rows.length, 1);
    assert.equal(
      store.rows[0].message,
      "[3] Bon baru masuk dan menunggu persetujuan Anda",
    );
    assert.equal(store.rows[0].type, "DEBT_NEW");
    assert.equal(store.rows[0].createdAt.getTime(), BASE_TIME.getTime() + 120_000);
  } finally {
    mock.timers.reset();
  }
});

test("2 notifikasi dengan tipe berbeda menghasilkan 2 baris", async () => {
  enableClock();
  try {
    const store = new MemoryNotificationStore();

    await notify(store, { type: "DEBT_NEW" });
    await notify(store, {
      type: "PAYMENT_CLAIMED",
      title: "Klaim Pembayaran Baru",
      message: "Customer mengirim klaim pembayaran untuk bon",
    });

    assert.equal(store.rows.length, 2);
    assert.deepEqual(
      store.rows.map((row) => row.type),
      ["DEBT_NEW", "PAYMENT_CLAIMED"],
    );
    assert.equal(store.rows[0].message.startsWith("["), false);
  } finally {
    mock.timers.reset();
  }
});

test("notifikasi setelah 10 menit lewat tidak digabung ke baris lama", async () => {
  enableClock();
  try {
    const store = new MemoryNotificationStore();

    await notify(store);
    mock.timers.tick(NOTIFICATION_BATCH_WINDOW_MS + 60_000);
    await notify(store);

    assert.equal(store.rows.length, 2);
    assert.equal(store.rows[1].message.startsWith("["), false);
  } finally {
    mock.timers.reset();
  }
});

test("notifikasi yang sudah dibaca tidak dipakai sebagai baris batch", async () => {
  enableClock();
  try {
    const store = new MemoryNotificationStore();

    await notify(store);
    store.rows[0].isRead = true;
    await notify(store);

    assert.equal(store.rows.length, 2);
  } finally {
    mock.timers.reset();
  }
});

test("baris batch lama tanpa prefiks dihitung sebagai 1 lalu jadi 2", async () => {
  enableClock();
  try {
    const store = new MemoryNotificationStore();
    store.rows.push({
      id: "legacy",
      userId: "user-1",
      title: "Bon Baru Masuk",
      message: "Bon baru masuk dan menunggu persetujuan Anda",
      type: "DEBT_NEW",
      isRead: false,
      createdAt: new Date(BASE_TIME.getTime() - 60_000),
    });

    await notify(store);

    assert.equal(store.rows.length, 1);
    assert.equal(
      store.rows[0].message,
      "[2] Bon baru masuk dan menunggu persetujuan Anda",
    );
  } finally {
    mock.timers.reset();
  }
});

test("debt_id ikut disimpan saat insert dan diperbarui saat batching", async () => {
  enableClock();
  try {
    const store = new MemoryNotificationStore();

    await notify(store, { debtId: "debt-1" });
    assert.equal(store.rows[0].debtId, "debt-1");

    mock.timers.tick(30_000);
    await notify(store, { debtId: "debt-2" });

    assert.equal(store.rows.length, 1);
    assert.equal(
      store.rows[0].message,
      "[2] Bon baru masuk dan menunggu persetujuan Anda",
    );
    assert.equal(store.rows[0].debtId, "debt-2");
  } finally {
    mock.timers.reset();
  }
});

test("notifikasi tanpa debtId tetap valid tanpa referensi bon", async () => {
  enableClock();
  try {
    const store = new MemoryNotificationStore();

    await notify(store, { debtId: undefined });

    assert.equal(store.rows.length, 1);
    assert.equal(store.rows[0].debtId, undefined);
  } finally {
    mock.timers.reset();
  }
});

test("push FCM dikirim setelah notifikasi tersimpan", async () => {
  enableClock();
  try {
    const store = new MemoryNotificationStore();
    store.fcmToken = "fcm-token-1";
    const sent: Array<Record<string, unknown>> = [];

    await notify(store, {}, async (payload) => {
      sent.push(payload);
    });

    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0], {
      token: "fcm-token-1",
      title: "Bon Baru Masuk",
      message: "Bon baru masuk dan menunggu persetujuan Anda",
      type: "DEBT_NEW",
      debtId: "debt-1",
    });
  } finally {
    mock.timers.reset();
  }
});

test("user tanpa token FCM tidak menerima push", async () => {
  enableClock();
  try {
    const store = new MemoryNotificationStore();
    let calls = 0;

    await notify(store, {}, async () => {
      calls += 1;
    });

    assert.equal(calls, 0);
  } finally {
    mock.timers.reset();
  }
});

test("kegagalan FCM tidak dilempar dan notifikasi tetap tersimpan", async () => {
  enableClock();
  try {
    const store = new MemoryNotificationStore();
    store.fcmToken = "fcm-token-1";

    await assert.doesNotReject(
      notify(store, {}, async () => {
        throw new Error("FCM unavailable");
      }),
    );
    assert.equal(store.rows.length, 1);
  } finally {
    mock.timers.reset();
  }
});

test("kegagalan database tidak dilempar ke pemanggil", async () => {
  enableClock();
  try {
    const store = new MemoryNotificationStore();
    store.failNextWrite = true;

    await assert.doesNotReject(notify(store));
    assert.equal(store.rows.length, 0);
  } finally {
    mock.timers.reset();
  }
});
