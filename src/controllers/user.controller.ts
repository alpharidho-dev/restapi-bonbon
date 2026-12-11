import { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { ZodError } from "zod";
import { db } from "../config/db.js";
import { users } from "../config/schema.js";
import {
  fcmTokenSchema,
  updateProfileSchema,
} from "../validations/user.validation.js";

type UserRow = typeof users.$inferSelect;

function toSafeUser(user: UserRow) {
  // Token perangkat tidak boleh keluar lewat API profil.
  const { passwordHash, fcmToken, ...safeUser } = user;
  return safeUser;
}

export async function getProfile(req: Request, res: Response) {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) {
      return res.status(404).json({
        status: "error",
        message: "User tidak ditemukan",
      });
    }

    return res.status(200).json({
      status: "success",
      message: "Profile berhasil diambil",
      data: toSafeUser(user),
    });
  } catch (error) {
    console.error("Get profile failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

/**
 * Simpan token FCM perangkat yang sedang login (`PATCH /users/fcm-token`).
 *
 * Satu user bisa berganti perangkat, jadi token ditimpa (bukan ditambah).
 * Token tidak pernah dikembalikan di response.
 */
export async function updateFcmToken(req: Request, res: Response) {
  try {
    const { fcmToken } = fcmTokenSchema.parse(req.body);
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    const [updatedUser] = await db
      .update(users)
      .set({ fcmToken })
      .where(eq(users.id, userId))
      .returning({ id: users.id });

    if (!updatedUser) {
      return res.status(404).json({
        status: "error",
        message: "User tidak ditemukan",
      });
    }

    return res.status(200).json({
      status: "success",
      message: "Token notifikasi berhasil disimpan",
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

    console.error("Update FCM token failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function updateProfile(req: Request, res: Response) {
  try {
    const { name, phone, consentNetwork, heirPhone } =
      updateProfileSchema.parse(req.body);
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    const updateData: Partial<typeof users.$inferInsert> = {};

    if (name !== undefined) {
      updateData.name = name;
    }

    if (phone !== undefined) {
      updateData.phone = phone;
    }

    if (consentNetwork !== undefined) {
      updateData.consentNetwork = consentNetwork;
    }

    if (heirPhone !== undefined) {
      // String kosong dipakai UI untuk menghapus nomor ahli waris.
      updateData.heirPhone = heirPhone.length > 0 ? heirPhone : null;
    }

    // Body kosong akan membuat Drizzle error "No values to set", jadi ditolak
    // lebih awal dengan pesan yang jelas.
    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        status: "error",
        message: "Tidak ada data yang diperbarui",
      });
    }

    const [updatedUser] = await db
      .update(users)
      .set(updateData)
      .where(eq(users.id, userId))
      .returning();

    if (!updatedUser) {
      return res.status(404).json({
        status: "error",
        message: "User tidak ditemukan",
      });
    }

    return res.status(200).json({
      status: "success",
      message: "Profile berhasil diperbarui",
      data: toSafeUser(updatedUser),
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

    // 23505 = unique_violation: nomor HP sudah dipakai user lain. Drizzle
    // membungkus error query, jadi kode Postgres bisa ada di cause.code.
    const dbError = error as { code?: string; cause?: { code?: string } };

    if (dbError?.cause?.code === "23505" || dbError?.code === "23505") {
      return res.status(409).json({
        status: "error",
        message: "No HP sudah terdaftar",
      });
    }

    console.error("Update profile failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}
