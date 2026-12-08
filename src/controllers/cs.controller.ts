import { Request, Response } from "express";
import { and, eq, sql } from "drizzle-orm";
import { ZodError } from "zod";
import { db } from "../config/db.js";
import { accountActions, debtEvents, debts, users } from "../config/schema.js";
import {
  amlDecisionSchema,
  idParamSchema,
  suspendUserSchema,
} from "../validations/cs.validation.js";

export async function suspendUser(req: Request, res: Response) {
  try {
    const { id: targetUserId } = idParamSchema.parse(req.params);
    const { reason } = suspendUserSchema.parse(req.body);
    const csId = req.user?.id;

    if (!csId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    if (targetUserId === csId) {
      return res.status(400).json({
        status: "error",
        message: "Tidak dapat menangguhkan akun sendiri",
      });
    }

    // Update akun dan catat aksi dalam satu transaksi. WHERE isActive = true
    // membuat suspend ganda tidak menghasilkan dua baris account_actions.
    const result = await db.transaction(async (tx) => {
      const [targetUser] = await tx
        .update(users)
        .set({ isActive: false })
        .where(and(eq(users.id, targetUserId), eq(users.isActive, true)))
        .returning({
          id: users.id,
          name: users.name,
          email: users.email,
          isActive: users.isActive,
        });

      if (!targetUser) {
        return null;
      }

      const [action] = await tx
        .insert(accountActions)
        .values({
          targetUserId,
          actionType: "SUSPEND",
          reason,
          performedBy: csId,
        })
        .returning();

      return { user: targetUser, action };
    });

    if (!result) {
      // Bedakan target tidak ada (404) dengan target yang sudah nonaktif (400).
      const [existingUser] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, targetUserId))
        .limit(1);

      return res.status(existingUser ? 400 : 404).json({
        status: "error",
        message: existingUser ? "Akun sudah tidak aktif" : "User tidak ditemukan",
      });
    }

    return res.status(200).json({
      status: "success",
      message: "Akun berhasil ditangguhkan",
      data: result,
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

    console.error("Suspend user failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function investigateAml(req: Request, res: Response) {
  try {
    const { id: debtId } = idParamSchema.parse(req.params);
    const { decision, note } = amlDecisionSchema.parse(req.body);
    const csId = req.user?.id;

    if (!csId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    // SRS 3.3.6: bon yang dinyatakan aman dianggap lunas penuh, jadi amount_paid
    // disamakan dengan amount di level database (sql) agar konsisten.
    const debtUpdate =
      decision === "SAFE"
        ? { status: "LUNAS", amountPaid: sql`${debts.amount}` }
        : { status: "MACET" };

    // Hanya bon berstatus PENDING_INVESTIGATION yang boleh diputus, dan kondisi
    // itu diulang di WHERE agar dua CS tidak memutus bon yang sama.
    const result = await db.transaction(async (tx) => {
      const [updatedDebt] = await tx
        .update(debts)
        .set({ ...debtUpdate, updatedAt: new Date() })
        .where(
          and(
            eq(debts.id, debtId),
            eq(debts.status, "PENDING_INVESTIGATION"),
          ),
        )
        .returning();

      if (!updatedDebt) {
        return null;
      }

      const [event] = await tx
        .insert(debtEvents)
        .values({
          debtId,
          eventType:
            decision === "SAFE" ? "AML_CLEARED" : "AML_FLAGGED",
          // debt_events tidak punya kolom keputusan, jadi hasil AML ditulis di
          // note agar riwayat bon tetap bisa dibaca.
          note: note ?? `Investigasi AML selesai: ${decision}`,
          createdBy: csId,
        })
        .returning();

      return { debt: updatedDebt, event };
    });

    if (!result) {
      const [existingDebt] = await db
        .select({ id: debts.id })
        .from(debts)
        .where(eq(debts.id, debtId))
        .limit(1);

      return res.status(existingDebt ? 400 : 404).json({
        status: "error",
        message: existingDebt
          ? "Bon tidak dalam status PENDING_INVESTIGATION"
          : "Bon tidak ditemukan",
      });
    }

    return res.status(200).json({
      status: "success",
      message:
        decision === "SAFE"
          ? "Investigasi selesai, bon dinyatakan lunas"
          : "Investigasi selesai, bon ditandai macet",
      data: result,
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

    console.error("Investigate AML failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}
