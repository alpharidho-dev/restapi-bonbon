import { Request, Response } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { ZodError } from "zod";
import { db } from "../config/db";
import { debts, stores } from "../config/schema";
import {
  claimPaymentSchema,
  createDebtSchema,
  debtIdParamSchema,
  rejectDebtSchema,
} from "../validations/debt.validation";

export async function createDebt(req: Request, res: Response) {
  try {
    const { qrCodeToken, amount, description, dueDate } =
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

    const [newDebt] = await db
      .insert(debts)
      .values({
        storeId: store.id,
        customerId,
        amount: amount.toString(),
        status: "MENUNGGU",
        description: description ?? null,
        dueDate: dueDate ?? null,
      })
      .returning();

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

    const pendingDebts = await db
      .select()
      .from(debts)
      .where(
        and(
          inArray(debts.storeId, storeIds),
          eq(debts.status, "MENUNGGU"),
        ),
      );

    return res.status(200).json({
      status: "success",
      message: "Bon menunggu persetujuan berhasil diambil",
      data: pendingDebts,
    });
  } catch (error) {
    console.error("Get owner debts failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function approveDebt(req: Request, res: Response) {
  try {
    const { id: debtId } = debtIdParamSchema.parse(req.params);
    const ownerId = req.user?.id;

    if (!ownerId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    // Multi-tenant isolation: bon hanya boleh disentuh bila tokonya milik owner ini.
    const [debt] = await db
      .select({ id: debts.id })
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
    const [updatedDebt] = await db
      .update(debts)
      .set({ status: "DISETUJUI", updatedAt: new Date() })
      .where(and(eq(debts.id, debtId), eq(debts.status, "MENUNGGU")))
      .returning();

    if (!updatedDebt) {
      return res.status(400).json({
        status: "error",
        message: "Bon sudah diproses",
      });
    }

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
      .select({ id: debts.id })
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

    const [updatedDebt] = await db
      .update(debts)
      .set({
        status: "DITOLAK",
        rejectionReason: rejection_reason,
        updatedAt: new Date(),
      })
      .where(and(eq(debts.id, debtId), eq(debts.status, "MENUNGGU")))
      .returning();

    if (!updatedDebt) {
      return res.status(400).json({
        status: "error",
        message: "Bon sudah diproses",
      });
    }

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
    const [updatedDebt] = await db
      .update(debts)
      .set({ status: "AKTIF", updatedAt: new Date() })
      .where(and(eq(debts.id, debtId), eq(debts.status, "DISETUJUI")))
      .returning();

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
    const [debt] = await db
      .select({ id: debts.id, status: debts.status })
      .from(debts)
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

    // Kondisi AKTIF diulang di WHERE agar dua klaim paralel tidak sama-sama lolos.
    const [updatedDebt] = await db
      .update(debts)
      .set({
        status: "VERIFIKASI",
        proofImageUrl: proof_image_url,
        paymentMethod: payment_method,
        note: note ?? null,
        updatedAt: new Date(),
      })
      .where(and(eq(debts.id, debtId), eq(debts.status, "AKTIF")))
      .returning();

    if (!updatedDebt) {
      return res.status(400).json({
        status: "error",
        message: "Bon tidak dalam status AKTIF",
      });
    }

    return res.status(200).json({
      status: "success",
      message: "Klaim pembayaran berhasil dikirim, menunggu verifikasi",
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
