import { Request, Response } from "express";
import { and, desc, eq } from "drizzle-orm";
import { ZodError } from "zod";
import { db } from "../config/db.js";
import { notifications } from "../config/schema.js";
import { notificationIdParamSchema } from "../validations/notification.validation.js";

export async function getNotifications(req: Request, res: Response) {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    // Hanya notifikasi milik user yang login, terbaru lebih dulu.
    // select() tanpa argumen kolom mengambil seluruh kolom, termasuk `debtId`
    // (kolom `debt_id`) yang dipakai FE untuk navigasi ke detail bon. Jangan
    // diganti menjadi select parsial tanpa menyertakan debtId.
    const userNotifications = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt));

    return res.status(200).json({
      status: "success",
      message: "Daftar notifikasi berhasil diambil",
      data: userNotifications,
    });
  } catch (error) {
    console.error("Get notifications failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function readNotification(req: Request, res: Response) {
  try {
    const { id: notificationId } = notificationIdParamSchema.parse(req.params);
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    // userId ikut di WHERE agar user tidak bisa menandai notifikasi milik orang
    // lain. Notifikasi yang bukan miliknya dijawab 404, bukan 403, supaya
    // keberadaannya tidak bocor.
    const [updatedNotification] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(eq(notifications.id, notificationId), eq(notifications.userId, userId)),
      )
      .returning();

    if (!updatedNotification) {
      return res.status(404).json({
        status: "error",
        message: "Notifikasi tidak ditemukan",
      });
    }

    return res.status(200).json({
      status: "success",
      message: "Notifikasi ditandai sudah dibaca",
      data: updatedNotification,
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

    console.error("Read notification failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}
