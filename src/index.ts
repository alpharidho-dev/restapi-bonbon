import express, { Request, Response } from "express";
import cors from "cors";
import dotenv from "dotenv";
import { db } from "./config/db";
import { users } from "./config/schema";
import authRoutes from "./routes/auth.routes";
import { authenticate } from "./middlewares/auth.middleware";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

app.use("/api/auth", authRoutes);

app.get("/", (_req: Request, res: Response) => {
  res.send("Hello Express + TypeScript!");
});

app.get("/api/profile", authenticate, (req: Request, res: Response) => {
  res.json({
    success: true,
    message: "Profile fetched successfully",
    data: req.user,
  });
});

app.get("/health", async (_req: Request, res: Response) => {
  try {
    const allUsers = await db.select().from(users);

    res.json({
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
