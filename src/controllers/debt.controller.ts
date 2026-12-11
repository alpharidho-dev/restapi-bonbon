import { Request, Response } from "express";
import { and, asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { ZodError } from "zod";
import { db } from "../config/db.js";
import { debtEvents, debts, stores, users } from "../config/schema.js";
import { createNotification } from "../utils/notification.js";
import {
  approveDebtSchema,
  claimPaymentSchema,
  createDebtSchema,
  debtIdParamSchema,
  partialPaymentSchema,
  rejectDebtSchema,
  verifyPaymentSchema,
} from "../validations/debt.validation.js";

export async function createDebt(req: Request, res: Response) {
  try {
    const { qrCodeToken, amount, description, dueDate, proofImageUrl } =
      createDebtSchema.parse(req.body);

    const customerId = req.user?.id;

    if (!customerId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    // Toko di-resolve dari QR code token yang dikirim, bukan dari storeId mentah.
    const [store] = await db
      .select({ id: stores.id, ownerId: stores.ownerId })
      .from(stores)
      .where(eq(stores.qrCodeToken, qrCodeToken))
      .limit(1);

    if (!store) {
      return res.status(404).json({
        status: "error",
        message: "Toko tidak ditemukan",
      });
    }

    // Anti-Self-Dealing: owner toko tidak boleh membuat bon di tokonya sendiri.
    if (store.ownerId === customerId) {
      return res.status(400).json({
        status: "error",
        message: "Anda tidak bisa membuat bon di toko Anda sendiri",
      });
    }

    // Anti-Spam: batasi pengajuan beruntun ke toko yang sama. Pelanggan setia
    // tidak diblokir karena batasnya berbasis jendela waktu, bukan total bon.
    const spamWindowStart = new Date(Date.now() - 10 * 60 * 1000);
    const [recentDebtCount] = await db
      .select({ total: sql<number>`count(*)` })
      .from(debts)
      .where(
        and(
          eq(debts.customerId, customerId),
          eq(debts.storeId, store.id),
          gte(debts.createdAt, spamWindowStart),
        ),
      );

    if (Number(recentDebtCount?.total ?? 0) >= 3) {
      return res.status(429).json({
        status: "error",
        message:
          "Terlalu banyak pengajuan bon dalam waktu singkat. Harap tunggu beberapa saat.",
      });
    }

    // Anti-Wash Trading (SRS 3.3.6): hanya bon yang benar-benar LUNAS dalam 24
    // jam terakhir yang dihitung, sehingga transaksi wajar tidak terblokir.
    const awtWindowStart = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [settledDebtCount] = await db
      .select({ total: sql<number>`count(*)` })
      .from(debts)
      .where(
        and(
          eq(debts.customerId, customerId),
          eq(debts.storeId, store.id),
          eq(debts.status, "LUNAS"),
          gte(debts.updatedAt, awtWindowStart),
        ),
      );

    if (Number(settledDebtCount?.total ?? 0) >= 10) {
      return res.status(400).json({
        status: "error",
        message:
          "Transaksi ditolak. Terdeteksi aktivitas transaksi tertutup (Anti-Wash Trading).",
      });
    }

    const [newDebt] = await db
      .insert(debts)
      .values({
        storeId: store.id,
        customerId,
        amount: amount.toString(),
        status: "MENUNGGU",
        description: description ?? null,
        dueDate: dueDate ?? null,
        proofImageUrl: proofImageUrl ?? null,
      })
      .returning();

    // Non-blocking: owner diberi tahu ada bon masuk yang menunggu persetujuan.
    if (newDebt) {
      await createNotification({
        userId: store.ownerId,
        title: "Bon Baru Masuk",
        message: "Bon baru masuk dan menunggu persetujuan Anda",
        type: "DEBT_NEW",
        debtId: newDebt.id,
      });
    }

    return res.status(201).json({
      status: "success",
      message: "Bon berhasil dibuat",
      data: newDebt,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        status: "error",
        message: "Validation failed",
        errors: error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    console.error("Create debt failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

/**
 * Ambil storeId milik owner yang sedang login. Dipakai bersama oleh inbox,
 * approve, dan reject agar isolasi multi-tenant konsisten.
 */
async function findStoreIdsByOwnerId(ownerId: string): Promise<string[]> {
  const rows = await db
    .select({ id: stores.id })
    .from(stores)
    .where(eq(stores.ownerId, ownerId));

  return rows.map((row) => row.id);
}

/**
 * Daftar bon milik customer yang sedang login, dipakai dashboard customer.
 * Nama toko ikut di-join supaya UI tidak perlu request tambahan per kartu.
 */
export async function getCustomerDebts(req: Request, res: Response) {
  try {
    const customerId = req.user?.id;

    if (!customerId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    const customerDebts = await db
      .select({
        id: debts.id,
        storeId: debts.storeId,
        storeName: stores.name,
        customerId: debts.customerId,
        amount: debts.amount,
        amountPaid: debts.amountPaid,
        status: debts.status,
        description: debts.description,
        rejectionReason: debts.rejectionReason,
        dueDate: debts.dueDate,
        proofImageUrl: debts.proofImageUrl,
        createdAt: debts.createdAt,
        updatedAt: debts.updatedAt,
      })
      .from(debts)
      .innerJoin(stores, eq(debts.storeId, stores.id))
      .where(eq(debts.customerId, customerId))
      .orderBy(desc(debts.createdAt));

    return res.status(200).json({
      status: "success",
      message: "Daftar bon berhasil diambil",
      data: customerDebts,
    });
  } catch (error) {
    console.error("Get customer debts failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function getOwnerDebts(req: Request, res: Response) {
  try {
    const ownerId = req.user?.id;

    if (!ownerId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    const storeIds = await findStoreIdsByOwnerId(ownerId);

    if (storeIds.length === 0) {
      return res.status(200).json({
        status: "success",
        message: "Bon menunggu persetujuan berhasil diambil",
        data: [],
      });
    }

    // customerName dan storeName ikut dikirim agar dashboard owner bisa
    // menampilkan identitas pengaju tanpa request tambahan per kartu.
    // Inbox berisi dua antrean: bon baru (MENUNGGU) dan klaim pembayaran yang
    // menunggu diverifikasi owner (VERIFIKASI). paymentMethod dan note ikut
    // dikirim karena dibutuhkan di halaman detail verifikasi.
    const inboxDebts = await db
      .select({
        id: debts.id,
        storeId: debts.storeId,
        storeName: stores.name,
        customerId: debts.customerId,
        customerName: users.name,
        amount: debts.amount,
        amountPaid: debts.amountPaid,
        status: debts.status,
        description: debts.description,
        rejectionReason: debts.rejectionReason,
        dueDate: debts.dueDate,
        proofImageUrl: debts.proofImageUrl,
        paymentMethod: debts.paymentMethod,
        note: debts.note,
        createdAt: debts.createdAt,
        updatedAt: debts.updatedAt,
      })
      .from(debts)
      .innerJoin(stores, eq(debts.storeId, stores.id))
      .innerJoin(users, eq(debts.customerId, users.id))
      .where(
        and(
          inArray(debts.storeId, storeIds),
          inArray(debts.status, ["MENUNGGU", "VERIFIKASI"]),
        ),
      )
      .orderBy(desc(debts.createdAt));

    return res.status(200).json({
      status: "success",
      message: "Daftar bon masuk berhasil diambil",
      data: inboxDebts,
    });
  } catch (error) {
    console.error("Get owner debts failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

/**
 * Daftar SELURUH bon milik toko owner yang login (tanpa filter status).
 * Dipakai dashboard owner untuk memisahkan data ke tab Pengajuan, Berjalan,
 * dan Riwayat di sisi client. Nama toko dan nama customer ikut di-join supaya
 * UI tidak perlu request tambahan per kartu.
 */
export async function getOwnerAllDebts(req: Request, res: Response) {
  try {
    const ownerId = req.user?.id;

    if (!ownerId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    // Multi-tenant isolation: filter langsung di kolom ownerId milik stores,
    // sehingga owner hanya melihat bon dari toko miliknya sendiri.
    // Sengaja TANPA filter status agar semua bon (MENUNGGU, DISETUJUI, AKTIF,
    // VERIFIKASI, DITOLAK, LUNAS, MACET, dst.) bisa dikelompokkan jadi tab.
    const ownerDebts = await db
      .select({
        id: debts.id,
        storeId: debts.storeId,
        storeName: stores.name,
        customerId: debts.customerId,
        customerName: users.name,
        amount: debts.amount,
        amountPaid: debts.amountPaid,
        status: debts.status,
        description: debts.description,
        rejectionReason: debts.rejectionReason,
        dueDate: debts.dueDate,
        proofImageUrl: debts.proofImageUrl,
        paymentMethod: debts.paymentMethod,
        note: debts.note,
        createdAt: debts.createdAt,
        updatedAt: debts.updatedAt,
      })
      .from(debts)
      .innerJoin(stores, eq(debts.storeId, stores.id))
      .innerJoin(users, eq(debts.customerId, users.id))
      .where(eq(stores.ownerId, ownerId))
      .orderBy(desc(debts.createdAt));

    return res.status(200).json({
      status: "success",
      message: "Daftar seluruh bon berhasil diambil",
      data: ownerDebts,
    });
  } catch (error) {
    console.error("Get owner all debts failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function approveDebt(req: Request, res: Response) {
  try {
    const { id: debtId } = debtIdParamSchema.parse(req.params);
    const { dueDate } = approveDebtSchema.parse(req.body);

    // SRS 3.3.6: due date wajib 7-90 hari sejak hari ini. Perbandingan memakai
    // tanggal kalender lokal server (bukan jam) agar jam request tidak
    // menggeser hasil hitungan.
    const today = new Date();
    const startOfToday = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
    );
    const [year, month, day] = dueDate.split("-").map(Number);
    const dueDateValue = new Date(year, month - 1, day);
    const diffDays = Math.round(
      (dueDateValue.getTime() - startOfToday.getTime()) / 86_400_000,
    );

    if (diffDays < 7 || diffDays > 90) {
      return res.status(400).json({
        status: "error",
        message: "Due date harus 7-90 hari dari hari ini",
      });
    }

    const ownerId = req.user?.id;

    if (!ownerId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    // Multi-tenant isolation: bon hanya boleh disentuh bila tokonya milik owner ini.
    const [debt] = await db
      .select({ id: debts.id, customerId: debts.customerId })
      .from(debts)
      .innerJoin(stores, eq(debts.storeId, stores.id))
      .where(and(eq(debts.id, debtId), eq(stores.ownerId, ownerId)))
      .limit(1);

    if (!debt) {
      return res.status(404).json({
        status: "error",
        message: "Bon tidak ditemukan",
      });
    }

    // Status MENUNGGU ikut jadi kondisi UPDATE: ini yang menutup race condition
    // bila dua owner/request memproses bon yang sama secara bersamaan.
    // SET LOCAL app.current_user_id (via set_config) dibaca trigger
    // trg_debts_log_status agar audit trail mencatat aktor yang sebenarnya.
    const updatedDebt = await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT set_config('app.current_user_id', ${ownerId}, true)`,
      );

      const [updated] = await tx
        .update(debts)
        .set({ status: "DISETUJUI", dueDate, updatedAt: new Date() })
        .where(and(eq(debts.id, debtId), eq(debts.status, "MENUNGGU")))
        .returning();

      return updated ?? null;
    });

    if (!updatedDebt) {
      return res.status(400).json({
        status: "error",
        message: "Bon sudah diproses",
      });
    }

    // Non-blocking: kegagalan notifikasi tidak membatalkan approve yang sukses.
    await createNotification({
      userId: debt.customerId,
      title: "Bon Disetujui",
      message: "Bon Anda telah disetujui oleh owner",
      type: "DEBT_APPROVED",
      debtId,
    });

    return res.status(200).json({
      status: "success",
      message: "Bon berhasil disetujui",
      data: updatedDebt,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        status: "error",
        message: "Validation failed",
        errors: error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    console.error("Approve debt failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function rejectDebt(req: Request, res: Response) {
  try {
    const { id: debtId } = debtIdParamSchema.parse(req.params);
    const { rejection_reason } = rejectDebtSchema.parse(req.body);
    const ownerId = req.user?.id;

    if (!ownerId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    const [debt] = await db
      .select({ id: debts.id, customerId: debts.customerId })
      .from(debts)
      .innerJoin(stores, eq(debts.storeId, stores.id))
      .where(and(eq(debts.id, debtId), eq(stores.ownerId, ownerId)))
      .limit(1);

    if (!debt) {
      return res.status(404).json({
        status: "error",
        message: "Bon tidak ditemukan",
      });
    }

    const updatedDebt = await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT set_config('app.current_user_id', ${ownerId}, true)`,
      );

      const [updated] = await tx
        .update(debts)
        .set({
          status: "DITOLAK",
          rejectionReason: rejection_reason,
          updatedAt: new Date(),
        })
        .where(and(eq(debts.id, debtId), eq(debts.status, "MENUNGGU")))
        .returning();

      return updated ?? null;
    });

    if (!updatedDebt) {
      return res.status(400).json({
        status: "error",
        message: "Bon sudah diproses",
      });
    }

    // Non-blocking: kegagalan notifikasi tidak membatalkan penolakan yang sukses.
    await createNotification({
      userId: debt.customerId,
      title: "Bon Ditolak",
      message: `Bon Anda ditolak. Alasan: ${rejection_reason}`,
      type: "DEBT_REJECTED",
      debtId,
    });

    return res.status(200).json({
      status: "success",
      message: "Bon berhasil ditolak",
      data: updatedDebt,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        status: "error",
        message: "Validation failed",
        errors: error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    console.error("Reject debt failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function confirmReceived(req: Request, res: Response) {
  try {
    const { id: debtId } = debtIdParamSchema.parse(req.params);
    const customerId = req.user?.id;

    if (!customerId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    // Kepemilikan bon: bon milik customer lain dijawab 404 agar tidak bocor.
    const [debt] = await db
      .select({ id: debts.id })
      .from(debts)
      .where(and(eq(debts.id, debtId), eq(debts.customerId, customerId)))
      .limit(1);

    if (!debt) {
      return res.status(404).json({
        status: "error",
        message: "Bon tidak ditemukan",
      });
    }

    // Atomic update: status DISETUJUI ikut jadi kondisi UPDATE agar konfirmasi
    // ganda (double click / request paralel) tidak bisa menimpa status lain.
    // set_config bersifat transaction-local, jadi harus berada di transaksi yang
    // sama dengan UPDATE agar trigger mencatat customer sebagai aktor audit.
    const updatedDebt = await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT set_config('app.current_user_id', ${customerId}, true)`,
      );

      const [updated] = await tx
        .update(debts)
        .set({ status: "AKTIF", updatedAt: new Date() })
        .where(and(eq(debts.id, debtId), eq(debts.status, "DISETUJUI")))
        .returning();

      return updated ?? null;
    });

    if (!updatedDebt) {
      return res.status(400).json({
        status: "error",
        message: "Bon tidak dalam status DISETUJUI",
      });
    }

    return res.status(200).json({
      status: "success",
      message: "Barang berhasil dikonfirmasi diterima",
      data: updatedDebt,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        status: "error",
        message: "Validation failed",
        errors: error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    console.error("Confirm received failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function claimPayment(req: Request, res: Response) {
  try {
    const { id: debtId } = debtIdParamSchema.parse(req.params);
    const { payment_method, proof_image_url, note } = claimPaymentSchema.parse(
      req.body,
    );
    const customerId = req.user?.id;

    if (!customerId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    // Kepemilikan bon: bon milik customer lain dijawab 404 agar tidak bocor.
    // ownerId ikut diambil supaya owner bisa dinotifikasi saat klaim masuk.
    const [debt] = await db
      .select({
        id: debts.id,
        status: debts.status,
        amount: debts.amount,
        ownerId: stores.ownerId,
      })
      .from(debts)
      .innerJoin(stores, eq(debts.storeId, stores.id))
      .where(and(eq(debts.id, debtId), eq(debts.customerId, customerId)))
      .limit(1);

    if (!debt) {
      return res.status(404).json({
        status: "error",
        message: "Bon tidak ditemukan",
      });
    }

    if (debt.status !== "AKTIF") {
      return res.status(400).json({
        status: "error",
        message: "Bon tidak dalam status AKTIF",
      });
    }

    // AML otomatis (SRS 3.3.6): bon di atas Rp 2.000.000 tidak langsung masuk
    // antrean verifikasi owner, tetapi ditahan untuk investigasi CS.
    const targetStatus =
      Number(debt.amount) > 2_000_000 ? "PENDING_INVESTIGATION" : "VERIFIKASI";

    // Kondisi AKTIF diulang di WHERE agar dua klaim paralel tidak sama-sama lolos.
    // set_config transaction-local dipasang di transaksi yang sama dengan UPDATE
    // supaya trigger trg_debts_log_status mencatat customer sebagai aktor audit.
    const updatedDebt = await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT set_config('app.current_user_id', ${customerId}, true)`,
      );

      const [updated] = await tx
        .update(debts)
        .set({
          status: targetStatus,
          proofImageUrl: proof_image_url,
          paymentMethod: payment_method,
          note: note ?? null,
          updatedAt: new Date(),
        })
        .where(and(eq(debts.id, debtId), eq(debts.status, "AKTIF")))
        .returning();

      return updated ?? null;
    });

    if (!updatedDebt) {
      return res.status(400).json({
        status: "error",
        message: "Bon tidak dalam status AKTIF",
      });
    }

    // Non-blocking: owner diberi tahu ada klaim pembayaran yang perlu diproses.
    await createNotification({
      userId: debt.ownerId,
      title: "Klaim Pembayaran Baru",
      message: "Customer mengirim klaim pembayaran untuk bon",
      type: "PAYMENT_CLAIMED",
      debtId,
    });

    return res.status(200).json({
      status: "success",
      message:
        targetStatus === "PENDING_INVESTIGATION"
          ? "Klaim pembayaran berhasil dikirim, menunggu investigasi CS"
          : "Klaim pembayaran berhasil dikirim, menunggu verifikasi",
      data: updatedDebt,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        status: "error",
        message: "Validation failed",
        errors: error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    console.error("Claim payment failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function verifyPayment(req: Request, res: Response) {
  try {
    const { id: debtId } = debtIdParamSchema.parse(req.params);
    const { action, reason } = verifyPaymentSchema.parse(req.body);
    const ownerId = req.user?.id;

    if (!ownerId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    // Multi-tenant isolation: bon hanya boleh diverifikasi owner pemilik tokonya.
    const [debt] = await db
      .select({
        id: debts.id,
        status: debts.status,
        customerId: debts.customerId,
        proofImageUrl: debts.proofImageUrl,
      })
      .from(debts)
      .innerJoin(stores, eq(debts.storeId, stores.id))
      .where(and(eq(debts.id, debtId), eq(stores.ownerId, ownerId)))
      .limit(1);

    if (!debt) {
      return res.status(404).json({
        status: "error",
        message: "Bon tidak ditemukan",
      });
    }

    if (debt.status !== "VERIFIKASI") {
      return res.status(400).json({
        status: "error",
        message: "Bon tidak dalam status VERIFIKASI",
      });
    }

    // Update + pencatatan event dibungkus satu transaksi agar status bon dan
    // riwayatnya tidak pernah berbeda.
    const updatedDebt = await db.transaction(async (tx) => {
      // Set aktor audit sebelum UPDATE agar trigger mencatat owner, bukan NULL.
      await tx.execute(
        sql`SELECT set_config('app.current_user_id', ${ownerId}, true)`,
      );

      // Kondisi VERIFIKASI diulang di WHERE agar dua verifikasi paralel tidak
      // sama-sama lolos (atomic conditional update).
      const [updated] = await tx
        .update(debts)
        .set(
          action === "APPROVE"
            ? {
                status: "LUNAS",
                // amountPaid = amount, dihitung di database agar tidak ada race
                // antara baca-then-tulis dari aplikasi.
                amountPaid: sql`${debts.amount}`,
                updatedAt: new Date(),
              }
            : {
                status: "AKTIF",
                // Bukti lama dibuang supaya customer mengunggah bukti baru.
                proofImageUrl: null,
                updatedAt: new Date(),
              },
        )
        .where(and(eq(debts.id, debtId), eq(debts.status, "VERIFIKASI")))
        .returning();

      if (!updated) {
        return null;
      }

      await tx.insert(debtEvents).values({
        debtId,
        eventType:
          action === "APPROVE" ? "PAYMENT_APPROVED" : "PAYMENT_REJECTED",
        // Alasan penolakan disimpan di event, bukan di `debts.rejection_reason`
        // yang khusus untuk penolakan bon.
        note: action === "REJECT" ? (reason ?? null) : null,
        // Simpan bukti yang diverifikasi; pada REJECT nilai ini sudah dikosongkan
        // di tabel debts, jadi ambil dari hasil SELECT di atas.
        proofImageUrl: debt.proofImageUrl,
        createdBy: ownerId,
      });

      return updated;
    });

    if (!updatedDebt) {
      return res.status(400).json({
        status: "error",
        message: "Bon tidak dalam status VERIFIKASI",
      });
    }

    // Non-blocking: kegagalan notifikasi tidak membatalkan verifikasi yang sukses.
    if (action === "APPROVE") {
      await createNotification({
        userId: debt.customerId,
        title: "Pembayaran Diverifikasi",
        message: "Pembayaran Anda telah diverifikasi. Bon Lunas.",
        type: "PAYMENT_VERIFIED",
        debtId,
      });
    }

    return res.status(200).json({
      status: "success",
      message:
        action === "APPROVE"
          ? "Pembayaran berhasil diverifikasi, bon lunas"
          : "Klaim pembayaran ditolak, bon kembali aktif",
      data: updatedDebt,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        status: "error",
        message: "Validation failed",
        errors: error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    console.error("Verify payment failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function addPartialPayment(req: Request, res: Response) {
  try {
    const { id: debtId } = debtIdParamSchema.parse(req.params);
    const { amount, note } = partialPaymentSchema.parse(req.body);
    const ownerId = req.user?.id;

    if (!ownerId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    const [debt] = await db
      .select({
        id: debts.id,
        status: debts.status,
        amount: debts.amount,
        amountPaid: debts.amountPaid,
      })
      .from(debts)
      .innerJoin(stores, eq(debts.storeId, stores.id))
      .where(and(eq(debts.id, debtId), eq(stores.ownerId, ownerId)))
      .limit(1);

    if (!debt) {
      return res.status(404).json({
        status: "error",
        message: "Bon tidak ditemukan",
      });
    }

    // Cicilan hanya masuk akal untuk bon yang sedang berjalan; bon LUNAS tidak
    // boleh ditambah lagi.
    if (debt.status !== "AKTIF") {
      return res.status(400).json({
        status: "error",
        message: "Bon tidak dalam status AKTIF",
      });
    }

    // Anti-overpay (SRS 3.3.6): cicilan tidak boleh melebihi sisa tagihan.
    // Kolom decimal dibaca sebagai string oleh driver, jadi dikonversi ke Number
    // sebelum dihitung.
    const remaining = Number(debt.amount) - Number(debt.amountPaid);

    if (amount > remaining) {
      return res.status(400).json({
        status: "error",
        message: "Cicilan melebihi sisa tagihan",
      });
    }

    // Penanda nominal ikut ditulis di `note` karena debt_events belum punya
    // kolom amount (menambah kolom butuh izin DDL).
    const eventNote = note
      ? `Pembayaran ${amount}: ${note}`
      : `Pembayaran ${amount}`;

    const updatedDebt = await db.transaction(async (tx) => {
      // Set aktor audit sebelum UPDATE agar trigger mencatat owner, bukan NULL.
      await tx.execute(
        sql`SELECT set_config('app.current_user_id', ${ownerId}, true)`,
      );

      // SUM dan penentuan LUNAS dikerjakan dalam satu statement agar dua cicilan
      // paralel tidak saling menimpa (read-modify-write dari aplikasi dihindari).
      const [updated] = await tx
        .update(debts)
        .set({
          amountPaid: sql`${debts.amountPaid} + ${amount}::numeric`,
          status: sql`CASE WHEN ${debts.amountPaid} + ${amount}::numeric >= ${debts.amount} THEN 'LUNAS' ELSE ${debts.status} END`,
          updatedAt: new Date(),
        })
        .where(and(eq(debts.id, debtId), eq(debts.status, "AKTIF")))
        .returning();

      if (!updated) {
        return null;
      }

      await tx.insert(debtEvents).values({
        debtId,
        eventType: "PARTIAL_PAYMENT",
        note: eventNote,
        createdBy: ownerId,
      });

      return updated;
    });

    if (!updatedDebt) {
      return res.status(400).json({
        status: "error",
        message: "Bon tidak dalam status AKTIF",
      });
    }

    return res.status(200).json({
      status: "success",
      message:
        updatedDebt.status === "LUNAS"
          ? "Pembayaran sebagian dicatat, bon lunas"
          : "Pembayaran sebagian berhasil dicatat",
      data: updatedDebt,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        status: "error",
        message: "Validation failed",
        errors: error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    console.error("Add partial payment failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function getDebtEvents(req: Request, res: Response) {
  try {
    const { id: debtId } = debtIdParamSchema.parse(req.params);
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    // CS boleh melihat semua riwayat bon untuk investigasi. Selain CS, hanya
    // customer pemilik bon dan owner pemilik tokonya yang boleh melihat.
    const isCs = (req.user?.roles ?? []).includes("cs");

    const [debt] = await db
      .select({
        id: debts.id,
        customerId: debts.customerId,
        ownerId: stores.ownerId,
      })
      .from(debts)
      .innerJoin(stores, eq(debts.storeId, stores.id))
      .where(eq(debts.id, debtId))
      .limit(1);

    if (!debt) {
      return res.status(404).json({
        status: "error",
        message: "Bon tidak ditemukan",
      });
    }

    if (!isCs && debt.customerId !== userId && debt.ownerId !== userId) {
      return res.status(403).json({
        status: "error",
        message:
          "Forbidden: You do not have permission to access this resource",
      });
    }

    // Audit trail dibaca dari yang paling lama agar urutannya sesuai kronologi.
    const events = await db
      .select()
      .from(debtEvents)
      .where(eq(debtEvents.debtId, debtId))
      .orderBy(asc(debtEvents.createdAt));

    return res.status(200).json({
      status: "success",
      message: "Riwayat bon berhasil diambil",
      data: events,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        status: "error",
        message: "Validation failed",
        errors: error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    console.error("Get debt events failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}
