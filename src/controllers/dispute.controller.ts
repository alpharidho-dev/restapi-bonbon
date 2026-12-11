import { Request, Response } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import { ZodError } from "zod";
import { db } from "../config/db.js";
import { debtEvents, debts, disputes, stores } from "../config/schema.js";
import { createNotification } from "../utils/notification.js";
import {
  createDisputeSchema,
  disputeIdParamSchema,
  resolveDisputeSchema,
} from "../validations/dispute.validation.js";

// Status bon yang boleh dibandingkan. Bon lunas/ditolak sudah selesai, jadi tidak
// bisa dijadikan sengketa.
const DISPUTABLE_DEBT_STATUSES = ["AKTIF", "MACET"];

// Status dispute yang masih berjalan; dipakai CS untuk daftar kerja.
const ACTIVE_DISPUTE_STATUSES = ["OPEN", "IN_REVIEW"];

export async function createDispute(req: Request, res: Response) {
  try {
    const { debtId, reason } = createDisputeSchema.parse(req.body);
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    const userRoles = req.user?.roles ?? [];
    const isCustomer = userRoles.includes("customer");
    const isOwner = userRoles.includes("owner");
    const isCs = userRoles.includes("cs");

    // Akun CS hasil registrasi otomatis juga punya role `customer`, sehingga tanpa
    // cek ini CS lolos pemeriksaan role lalu baru ditolak 404 saat cek kepemilikan.
    // CS yang sekaligus owner tetap boleh mengajukan banding sebagai owner.
    if (isCs && !isOwner) {
      return res.status(403).json({
        status: "error",
        message:
          "Forbidden: You do not have permission to access this resource",
      });
    }

    if (!isCustomer && !isOwner) {
      return res.status(403).json({
        status: "error",
        message:
          "Forbidden: You do not have permission to access this resource",
      });
    }

    // Ambil bon sekaligus pemilik tokonya, lalu pastikan pelapor benar-benar
    // pihak yang terlibat. Pihak lain dijawab 404 agar keberadaan bon tidak bocor.
    const [debt] = await db
      .select({
        id: debts.id,
        status: debts.status,
        customerId: debts.customerId,
        ownerId: stores.ownerId,
      })
      .from(debts)
      .innerJoin(stores, eq(debts.storeId, stores.id))
      .where(eq(debts.id, debtId))
      .limit(1);

    if (!debt || (debt.customerId !== userId && debt.ownerId !== userId)) {
      return res.status(404).json({
        status: "error",
        message: "Bon tidak ditemukan",
      });
    }

    if (!DISPUTABLE_DEBT_STATUSES.includes(debt.status)) {
      return res.status(400).json({
        status: "error",
        message: "Bon tidak dalam status AKTIF atau MACET",
      });
    }

    // Update status bon + insert dispute + catat event dalam satu transaksi.
    // Kondisi status diulang di WHERE agar dua banding paralel tidak sama-sama
    // lolos dan meninggalkan dua dispute untuk satu bon.
    const created = await db.transaction(async (tx) => {
      const [updatedDebt] = await tx
        .update(debts)
        .set({ status: "SENGKETA", updatedAt: new Date() })
        .where(
          and(
            eq(debts.id, debtId),
            inArray(debts.status, DISPUTABLE_DEBT_STATUSES),
          ),
        )
        .returning();

      if (!updatedDebt) {
        return null;
      }

      const [newDispute] = await tx
        .insert(disputes)
        .values({
          debtId,
          raisedBy: userId,
          reason,
          status: "OPEN",
        })
        .returning();

      await tx.insert(debtEvents).values({
        debtId,
        eventType: "DISPUTE_CREATED",
        note: reason,
        createdBy: userId,
      });

      return { dispute: newDispute, debt: updatedDebt };
    });

    if (!created) {
      return res.status(400).json({
        status: "error",
        message: "Bon tidak dalam status AKTIF atau MACET",
      });
    }

    // Non-blocking: pihak lawan diberi tahu bahwa banding sudah dibuka.
    const counterpartyId =
      userId === debt.customerId ? debt.ownerId : debt.customerId;

    await createNotification({
      userId: counterpartyId,
      title: "Banding Dibuka",
      message: `Banding dibuka untuk bon ${debtId}`,
      type: "DISPUTE_OPENED",
      debtId,
    });

    return res.status(201).json({
      status: "success",
      message: "Banding berhasil diajukan",
      data: created,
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

    console.error("Create dispute failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function getCsDisputes(_req: Request, res: Response) {
  try {
    const openDisputes = await db
      .select()
      .from(disputes)
      .where(inArray(disputes.status, ACTIVE_DISPUTE_STATUSES));

    return res.status(200).json({
      status: "success",
      message: "Daftar banding berhasil diambil",
      data: openDisputes,
    });
  } catch (error) {
    console.error("Get CS disputes failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function resolveDispute(req: Request, res: Response) {
  try {
    const { id: disputeId } = disputeIdParamSchema.parse(req.params);
    const { winner, resolution_note } = resolveDisputeSchema.parse(req.body);
    const csId = req.user?.id;

    if (!csId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    // Sekalian ambil kedua pihak bon: dipakai untuk menentukan penerima
    // notifikasi pemenang dan pihak yang kalah setelah putusan.
    const [dispute] = await db
      .select({
        id: disputes.id,
        debtId: disputes.debtId,
        status: disputes.status,
        customerId: debts.customerId,
        ownerId: stores.ownerId,
      })
      .from(disputes)
      .innerJoin(debts, eq(disputes.debtId, debts.id))
      .innerJoin(stores, eq(debts.storeId, stores.id))
      .where(eq(disputes.id, disputeId))
      .limit(1);

    if (!dispute) {
      return res.status(404).json({
        status: "error",
        message: "Banding tidak ditemukan",
      });
    }

    if (!ACTIVE_DISPUTE_STATUSES.includes(dispute.status)) {
      return res.status(400).json({
        status: "error",
        message: "Banding sudah diselesaikan",
      });
    }

    // SRS 3.3.6: bila customer menang, bon dinyatakan lunas dan amount_paid
    // disamakan dengan amount langsung di database (sql), bukan dari nilai yang
    // dibaca aplikasi, agar tetap konsisten meski ada update paralel.
    const debtUpdate =
      winner === "CUSTOMER"
        ? { status: "LUNAS", amountPaid: sql`${debts.amount}` }
        : { status: "MACET" };

    // Putusan CS ditulis ke dispute, bon, dan riwayat dalam satu transaksi supaya
    // tidak ada kondisi setengah jadi (mis. dispute RESOLVED tapi bon SENGKETA).
    const resolved = await db.transaction(async (tx) => {
      // Kondisi status diulang di WHERE agar dua CS tidak bisa memutus dua kali.
      const [updatedDispute] = await tx
        .update(disputes)
        .set({
          status: "RESOLVED",
          resolutionNote: resolution_note,
          resolvedBy: csId,
        })
        .where(
          and(
            eq(disputes.id, disputeId),
            inArray(disputes.status, ACTIVE_DISPUTE_STATUSES),
          ),
        )
        .returning();

      if (!updatedDispute) {
        return null;
      }

      const [updatedDebt] = await tx
        .update(debts)
        .set({ ...debtUpdate, updatedAt: new Date() })
        .where(eq(debts.id, dispute.debtId))
        .returning();

      await tx.insert(debtEvents).values({
        debtId: dispute.debtId,
        eventType: "DISPUTE_RESOLVED",
        // Hasil putusan disimpan di note karena debt_events tidak punya kolom
        // khusus; winner dicatat agar jelas siapa yang dimenangkan.
        note: `[${winner}] ${resolution_note}`,
        createdBy: csId,
      });

      return { dispute: updatedDispute, debt: updatedDebt };
    });

    if (!resolved) {
      return res.status(400).json({
        status: "error",
        message: "Banding sudah diselesaikan",
      });
    }

    // Non-blocking: notifikasi dikirim ke kedua pihak (bukan hanya pemenang)
    // dan kegagalannya tidak membatalkan putusan yang sudah tersimpan.
    const winnerId =
      winner === "CUSTOMER" ? dispute.customerId : dispute.ownerId;
    const loserId =
      winner === "CUSTOMER" ? dispute.ownerId : dispute.customerId;

    await Promise.all([
      createNotification({
        userId: winnerId,
        title: "Banding Dimenangkan",
        message: `Banding Anda untuk bon ${dispute.debtId} dimenangkan. Catatan CS: ${resolution_note}`,
        type: "DISPUTE_RESOLVED",
        debtId: dispute.debtId,
      }),
      createNotification({
        userId: loserId,
        title: "Banding Dikalahkan",
        message: `Banding untuk bon ${dispute.debtId} diputuskan untuk pihak lawan. Catatan CS: ${resolution_note}`,
        type: "DISPUTE_RESOLVED",
        debtId: dispute.debtId,
      }),
    ]);

    return res.status(200).json({
      status: "success",
      message:
        winner === "CUSTOMER"
          ? "Banding selesai, bon dinyatakan lunas"
          : "Banding selesai, bon dinyatakan macet",
      data: resolved,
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

    console.error("Resolve dispute failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}
