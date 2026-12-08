import { NextFunction, Request, Response } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../config/db.js";
import { roles, userRoles, users } from "../config/schema.js";
import type { AuthPayload } from "../types/express.js";

// `id` di dalam JWT harus UUID; kalau tidak, jangan sampai nilainya dipakai
// untuk query Postgres (akan error "invalid input syntax for type uuid").
const tokenUserIdSchema = z.string().uuid();

async function findRoleNamesByUserId(userId: string): Promise<string[]> {
  const rows = await db
    .select({ name: roles.name })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId));

  return rows.map((row) => row.name);
}

/**
 * Middleware autentikasi:
 * 1. Verifikasi signature & expiry JWT.
 * 2. Ambil ulang user dari database berdasarkan `id` di payload — JWT tidak
 *    lagi dipercaya sebagai sumber status akun.
 * 3. Tolak (401) jika user sudah tidak ada, tolak (403) jika akun ditangguhkan.
 * 4. Muat role terbaru dari `user_roles` + `roles` sehingga perubahan role
 *    langsung berlaku tanpa menunggu token kedaluwarsa.
 */
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    res.status(401).json({
      success: false,
      message: "Unauthorized: No token provided",
    });
    return;
  }

  const [scheme, token] = authHeader.split(" ");

  if (scheme !== "Bearer" || !token) {
    res.status(401).json({
      success: false,
      message: "Unauthorized: No token provided",
    });
    return;
  }

  let decoded: JwtPayload & { id?: unknown };

  try {
    const verified = jwt.verify(token, process.env.JWT_SECRET!);

    if (typeof verified === "string") {
      res.status(401).json({
        success: false,
        message: "Unauthorized: Invalid token",
      });
      return;
    }

    decoded = verified as JwtPayload & { id?: unknown };
  } catch (error) {
    res.status(401).json({
      success: false,
      message: "Unauthorized: Invalid token",
    });
    return;
  }

  const parsedUserId = tokenUserIdSchema.safeParse(decoded.id);

  if (!parsedUserId.success) {
    res.status(401).json({
      success: false,
      message: "Unauthorized: Invalid token",
    });
    return;
  }

  const userId = parsedUserId.data;

  try {
    const [currentUser] = await db
      .select({ id: users.id, isActive: users.isActive })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    // Token valid tapi akunnya sudah dihapus / tidak pernah ada.
    if (!currentUser) {
      res.status(401).json({
        success: false,
        message: "Unauthorized: User not found",
      });
      return;
    }

    if (!currentUser.isActive) {
      res.status(403).json({
        success: false,
        message: "Akun ditangguhkan. Hubungi CS.",
      });
      return;
    }

    const userRoleNames = await findRoleNamesByUserId(currentUser.id);

    req.user = {
      ...(decoded as AuthPayload),
      id: currentUser.id,
      roles: userRoleNames,
    };

    next();
  } catch (error) {
    console.error("Authentication failed:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
}

export default authenticate;
