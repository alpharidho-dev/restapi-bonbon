import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { eq } from "drizzle-orm";
import { ZodError } from "zod";
import { db } from "../config/db";
import { users } from "../config/schema";
import { registerSchema, loginSchema } from "../validations/auth.validation";

type UserRow = typeof users.$inferSelect;

function toSafeUser(user: UserRow) {
  const { passwordHash, ...safeUser } = user;
  return safeUser;
}

export async function register(req: Request, res: Response) {
  try {
    const { name, email, phone, password, hasStore } = registerSchema.parse(
      req.body,
    );

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing.length > 0) {
      return res.status(409).json({
        status: "error",
        message: "Email is already registered",
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const finalName = name ?? email.split("@")[0];

    const [newUser] = await db
      .insert(users)
      .values({
        name: finalName,
        email,
        phone,
        passwordHash,
        hasStore: hasStore ?? false,
      })
      .returning();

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

    console.error("Register failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
}

export async function login(req: Request, res: Response) {
  try {
    const { email, password } = loginSchema.parse(req.body);

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (!user) {
      return res.status(401).json({
        status: "error",
        message: "Invalid email or password",
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

    if (!isPasswordValid) {
      return res.status(401).json({
        status: "error",
        message: "Invalid email or password",
      });
    }

    const token = jwt.sign(
      { id: user.id, is_cs: user.isCs, has_store: user.hasStore },
      process.env.JWT_SECRET!,
      { expiresIn: "24h" },
    );

    return res.status(200).json({
      status: "success",
      message: "Login successful",
      data: {
        token,
        user: toSafeUser(user),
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
