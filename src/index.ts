import express, { Request, Response } from "express";
import cors from "cors";
import dotenv from "dotenv";
import { db } from "./config/db";
import { users } from "./config/schema";
import authRoutes from "./routes/auth.routes";
import { authenticate } from "./middlewares/auth.middleware";
import swaggerUi from "swagger-ui-express";
import { swaggerSpec } from "./config/swagger";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.get("/", (_req: Request, res: Response) => {
  res.send("Hello Express + TypeScript!");
});

/**
 * @openapi
 * /api/profile:
 *   get:
 *     summary: Get the authenticated user's JWT payload
 *     description: >
 *       Endpoint dummy yang dilindungi middleware `authenticate`. Mengembalikan
 *       payload JWT yang sudah didecode (id, roles, iat, exp).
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

const PORT = 3000;

app.listen(PORT, () => {
  console.log(`BonBon API listening on http://localhost:${PORT}`);
});
