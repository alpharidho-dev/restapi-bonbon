import { randomUUID } from "crypto";
import { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { ZodError } from "zod";
import { db } from "../config/db.js";
import { stores } from "../config/schema.js";
import { createStoreSchema } from "../validations/store.validation.js";

export async function createStore(req: Request, res: Response) {
  try {
    const { name } = createStoreSchema.parse(req.body);
    const ownerId = req.user?.id;

    if (!ownerId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    // Satu owner hanya boleh punya satu toko, supaya GET /api/stores/me tidak
    // ambigu saat owner mencoba membuat toko kedua.
    const [existingStore] = await db
      .select({ id: stores.id })
      .from(stores)
      .where(eq(stores.ownerId, ownerId))
      .limit(1);

    if (existingStore) {
      return res.status(409).json({
        status: "error",
        message: "Anda sudah memiliki toko",
      });
    }

    // qrCodeToken dipakai customer untuk membuat bon (createDebt), jadi harus
    // unik. UUID v4 praktis tidak mungkin bentrok.
    const [newStore] = await db
      .insert(stores)
      .values({
        ownerId,
        name,
        qrCodeToken: randomUUID(),
      })
      .returning();

    return res.status(201).json({
      status: "success",
      message: "Toko berhasil dibuat",
      data: newStore,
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

    console.error("Create store failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function getStoreByQrToken(req: Request, res: Response) {
  try {
    const qrCodeToken = String(req.params.qrCodeToken ?? "").trim();

    if (!qrCodeToken) {
      return res.status(400).json({
        status: "error",
        message: "Token QR wajib diisi",
      });
    }

    // Endpoint publik (dipakai customer setelah scan QR): hanya nama toko yang
    // dikirim, karena itu saja yang dibutuhkan untuk menampilkan konteks form.
    const [store] = await db
      .select({ name: stores.name, qrCodeToken: stores.qrCodeToken })
      .from(stores)
      .where(eq(stores.qrCodeToken, qrCodeToken))
      .limit(1);

    if (!store) {
      return res.status(404).json({
        status: "error",
        message: "Toko tidak ditemukan",
      });
    }

    return res.status(200).json({
      status: "success",
      message: "Toko berhasil diambil",
      data: store,
    });
  } catch (error) {
    console.error("Get store by QR token failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function getMyStore(req: Request, res: Response) {
  try {
    const ownerId = req.user?.id;

    if (!ownerId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    const [store] = await db
      .select()
      .from(stores)
      .where(eq(stores.ownerId, ownerId))
      .limit(1);

    if (!store) {
      return res.status(404).json({
        status: "error",
        message: "Toko tidak ditemukan",
      });
    }

    return res.status(200).json({
      status: "success",
      message: "Toko berhasil diambil",
      data: store,
    });
  } catch (error) {
    console.error("Get my store failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}
