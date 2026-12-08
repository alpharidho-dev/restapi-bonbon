import express, { Request, Response } from "express";
import cors from "cors";
import dotenv from "dotenv";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { db } from "./config/db.js";
import { users } from "./config/schema.js";
import authRoutes from "./routes/auth.routes.js";
import debtRoutes from "./routes/debt.routes.js";
import csRoutes from "./routes/cs.routes.js";
import disputeRoutes, { csRouter as csDisputeRoutes } from "./routes/dispute.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import storeRoutes from "./routes/store.routes.js";
import userRoutes from "./routes/user.routes.js";
import uploadRoutes from "./routes/upload.routes.js";
import { authenticate } from "./middlewares/auth.middleware.js";
import { requireRole } from "./middlewares/role.middleware.js";
import swaggerUi from "swagger-ui-express";
import { swaggerSpec } from "./config/swagger.js";

dotenv.config();

const app = express();

// Header keamanan (X-Content-Type-Options, X-Frame-Options, HSTS, CSP, dsb).
// Wajib dipasang paling awal agar ikut terkirim pada semua response.
app.use(helmet());

app.use(cors());
app.use(express.json());

// Anti brute-force untuk endpoint kredensial: maksimal 5 request / menit / IP.
// Disimpan di memori proses; kalau API di-scale ke banyak instance, ganti ke
// store terpusat (mis. Redis) supaya hitungannya tetap akurat.
const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: "error",
    message: "Terlalu banyak percobaan. Silakan coba lagi dalam 1 menit.",
  },
});

app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);

app.use("/api/auth", authRoutes);
app.use("/api/debts", debtRoutes);
app.use("/api/disputes", disputeRoutes);
app.use("/api/cs", csDisputeRoutes);
app.use("/api/cs", csRoutes);
app.use("/api/stores", storeRoutes);
app.use("/api/users", userRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api/notifications", notificationRoutes);
// CSP dinonaktifkan hanya untuk Swagger UI karena swagger-ui-express memakai
// inline script inisialisasi yang akan diblokir oleh CSP default helmet.
app.use(
  "/api-docs",
  helmet({ contentSecurityPolicy: false }),
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec),
);

app.get("/", (_req: Request, res: Response) => {
  res.send("Hello Express + TypeScript!");
});

/**
 * @openapi
 * /api/profile:
 *   get:
 *     summary: Get the authenticated user's JWT payload
 *     description: >
 *       Endpoint dummy yang dilindungi middleware `authenticate`. `id` dan
 *       `roles` diambil ulang dari database (bukan dipercaya dari klaim token),
 *       sehingga perubahan role atau penangguhan akun langsung berlaku. `iat`
 *       dan `exp` berasal dari token.
 *     tags:
 *       - Profile
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Profile fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: Profile fetched successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     id:
 *                       type: string
 *                       format: uuid
 *                     roles:
 *                       type: array
 *                       items:
 *                         type: string
 *                       example: ["customer"]
 *                     iat:
 *                       type: integer
 *                     exp:
 *                       type: integer
 *       401:
 *         description: No token provided or invalid/expired token
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: false
 *                 message:
 *                   type: string
 *                   example: "Unauthorized: No token provided"
 */
app.get("/api/profile", authenticate, (req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: "Profile fetched successfully",
    data: req.user,
  });
});

/**
 * @openapi
 * /api/owner/dashboard:
 *   get:
 *     summary: Owner dashboard (testing RBAC)
 *     description: >
 *       Endpoint testing yang dilindungi `authenticate` lalu `requireRole("owner")`.
 *       Mengembalikan 403 jika token valid tetapi user tidak memiliki role owner.
 *     tags:
 *       - Owner
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Owner dashboard fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: Welcome to Owner Dashboard
 *       401:
 *         description: No token provided or invalid/expired token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: User does not have the owner role
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
app.get(
  "/api/owner/dashboard",
  authenticate,
  requireRole("owner"),
  (_req: Request, res: Response) => {
    res.status(200).json({
      success: true,
      message: "Welcome to Owner Dashboard",
    });
  },
);

/**
 * @openapi
 * /api/cs/dashboard:
 *   get:
 *     summary: Customer Service dashboard (testing RBAC)
 *     description: >
 *       Endpoint testing yang dilindungi `authenticate` lalu `requireRole("cs")`.
 *       Mengembalikan 403 jika token valid tetapi user tidak memiliki role cs.
 *     tags:
 *       - CS
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: CS dashboard fetched successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: Welcome to CS Dashboard
 *       401:
 *         description: No token provided or invalid/expired token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: User does not have the cs role
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
app.get(
  "/api/cs/dashboard",
  authenticate,
  requireRole("cs"),
  (_req: Request, res: Response) => {
    res.status(200).json({
      success: true,
      message: "Welcome to CS Dashboard",
    });
  },
);

app.get("/health", async (_req: Request, res: Response) => {
  try {
    const allUsers = await db.select().from(users);

    res.status(200).json({
      status: "success",
      message: "BonBon API connected to DB",
      totalUsers: allUsers.length,
    });
  } catch (error) {
    console.error("Health check failed:", error);
    res.status(500).json({
      status: "error",
      message: "BonBon API failed to connect to DB",
    });
  }
});

const PORT = Number(process.env.PORT) || 3000;

if (!process.env.VERCEL) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BonBon API listening on http://0.0.0.0:${PORT}`);
  });
}

export default app;
