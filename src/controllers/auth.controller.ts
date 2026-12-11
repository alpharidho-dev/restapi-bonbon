import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { eq } from "drizzle-orm";
import { ZodError } from "zod";
import { db } from "../config/db.js";
import { roles, userRoles, users } from "../config/schema.js";
import { registerSchema, loginSchema } from "../validations/auth.validation.js";

type UserRow = typeof users.$inferSelect;

function toSafeUser(user: UserRow) {
  const { passwordHash, ...safeUser } = user;
  return safeUser;
}

async function findRoleNamesByUserId(userId: string): Promise<string[]> {
  const rows = await db
    .select({ name: roles.name })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId));

  return rows.map((row) => row.name);
}

export async function register(req: Request, res: Response) {
  try {
    const { name, email, phone, password } = registerSchema.parse(req.body);
    // Email disimpan & di-query dalam bentuk lowercase agar tidak ada duplikat
    // yang hanya berbeda kapitalisasi (mis. A@mail.com vs a@mail.com).
    const normalizedEmail = email.toLowerCase();

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existing.length > 0) {
      return res.status(409).json({
        status: "error",
        message: "Email is already registered",
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const finalName = name ?? normalizedEmail.split("@")[0];

    const [newUser] = await db
      .insert(users)
      .values({
        name: finalName,
        email: normalizedEmail,
        phone,
        passwordHash,
      })
      .returning();

    const [customerRole] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.name, "customer"))
      .limit(1);

    if (!customerRole) {
      // Rollback user creation so we never leave a user without a role.
      await db.delete(users).where(eq(users.id, newUser.id));
      console.error("Register failed: role 'customer' is not seeded");

      return res.status(500).json({
        status: "error",
        message: "Internal server error",
      });
    }

    await db.insert(userRoles).values({
      userId: newUser.id,
      roleId: customerRole.id,
    });

    return res.status(201).json({
      status: "success",
      message: "User registered successfully",
      data: toSafeUser(newUser),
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

    // 23505 = Postgres unique_violation. Bisa terjadi saat dua request register
    // paralel lolos pengecekan "existing" di atas, atau saat nomor HP sudah
    // dipakai user lain. Drizzle membungkus error query, jadi kode Postgres
    // bisa berada di `error.cause.code` maupun `error.code`.
    const dbError = error as { code?: string; cause?: { code?: string } };

    if (dbError?.cause?.code === "23505" || dbError?.code === "23505") {
      return res.status(409).json({
        status: "error",
        message: "Email atau No HP sudah terdaftar",
      });
    }

    console.error("Register failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

/// Tambahkan role `owner` ke akun yang sedang login. Idempoten: akun yang
/// sudah owner tidak mendapat baris `user_roles` kedua. Token lama tetap sah
/// karena middleware memuat ulang role dari database pada setiap request.
export async function upgradeToOwner(req: Request, res: Response) {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        status: "error",
        message: "Unauthorized: Authentication required",
      });
    }

    const currentRoles = await findRoleNamesByUserId(userId);

    if (currentRoles.includes("owner")) {
      return res.status(200).json({
        status: "success",
        message: "Akun sudah memiliki akses owner",
        data: { roles: currentRoles },
      });
    }

    const [ownerRole] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.name, "owner"))
      .limit(1);

    if (!ownerRole) {
      console.error("Upgrade failed: role 'owner' is not seeded");

      return res.status(500).json({
        status: "error",
        message: "Internal server error",
      });
    }

    await db
      .insert(userRoles)
      .values({ userId, roleId: ownerRole.id })
      .onConflictDoNothing();

    const updatedRoles = await findRoleNamesByUserId(userId);

    return res.status(200).json({
      status: "success",
      message: "Akun berhasil diupgrade menjadi owner",
      data: { roles: updatedRoles },
    });
  } catch (error) {
    console.error("Upgrade to owner failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function login(req: Request, res: Response) {
  try {
    const { email, password } = loginSchema.parse(req.body);
    // Samakan dengan bentuk penyimpanan di register agar login tetap cocok.
    const normalizedEmail = email.toLowerCase();

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!user) {
      return res.status(401).json({
        status: "error",
        message: "Invalid email or password",
      });
    }

    // Akun yang ditangguhkan CS tidak boleh menerima token baru. Middleware
    // authenticate tetap memeriksa ulang is_active, tetapi login sebaiknya
    // menolak lebih awal agar token untuk akun nonaktif tidak pernah terbit.
    if (user.isActive === false) {
      return res.status(403).json({
        status: "error",
        message: "Akun ditangguhkan. Hubungi CS.",
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

    if (!isPasswordValid) {
      return res.status(401).json({
        status: "error",
        message: "Invalid email or password",
      });
    }

    const userRoleNames = await findRoleNamesByUserId(user.id);

    const token = jwt.sign(
      { id: user.id, roles: userRoleNames },
      process.env.JWT_SECRET!,
      { expiresIn: "24h" },
    );

    return res.status(200).json({
      status: "success",
      message: "Login successful",
      data: {
        token,
        user: {
          ...toSafeUser(user),
          roles: userRoleNames,
        },
      },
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

    console.error("Login failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}
