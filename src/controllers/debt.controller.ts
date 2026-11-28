import { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { ZodError } from "zod";
import { db } from "../config/db";
import { debts, stores } from "../config/schema";
import { createDebtSchema } from "../validations/debt.validation";

export async function createDebt(req: Request, res: Response) {
  try {
    const { storeId, amount, description, dueDate } = createDebtSchema.parse(
      req.body,
    );

    const customerId = req.user?.id;

    if (!customerId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    const [store] = await db
      .select({ id: stores.id, ownerId: stores.ownerId })
      .from(stores)
      .where(eq(stores.id, storeId))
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
        storeId,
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
