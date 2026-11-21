import express, { Request, Response } from "express";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

app.get("/", (_req: Request, res: Response) => {
  res.send("Hello Express + TypeScript!");
});

app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "success", message: "BonBon API is running" });
});

const PORT = 3000;

app.listen(PORT, () => {
  console.log(`BonBon API listening on http://localhost:${PORT}`);
});
