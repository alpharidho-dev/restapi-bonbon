import express from "express";
import { createDebt } from "../controllers/debt.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { requireRole } from "../middlewares/role.middleware";

const router = express.Router();

/**
 * @openapi
 * /api/debts:
 *   post:
 *     summary: Create a new debt (bon) as a customer
 *     description: >
 *       Membuat bon baru dengan status `MENUNGGU`. Hanya role `customer` yang
 *       diizinkan. Endpoint menolak (400) bila `storeId` milik toko milik
 *       customer itu sendiri (anti-self-dealing). Field divalidasi dengan Zod
 *       `createDebtSchema`.
 *     tags:
 *       - Debts
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - storeId
 *               - amount
 *             properties:
 *               storeId:
 *                 type: string
 *                 format: uuid
 *                 example: 3f1b6f0a-9c1e-4f7a-b2d4-1a2b3c4d5e6f
 *               amount:
 *                 type: number
 *                 minimum: 1
 *                 maximum: 5000000
 *                 example: 150000
 *               description:
 *                 type: string
 *                 maxLength: 255
 *                 example: Bon sembako mingguan
 *               dueDate:
 *                 type: string
 *                 format: date
 *                 example: "2026-12-31"
 *     responses:
 *       201:
 *         description: Debt created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 message:
 *                   type: string
 *                   example: Bon berhasil dibuat
 *                 data:
 *                   $ref: '#/components/schemas/Debt'
 *       400:
 *         description: Validation failed or self-dealing attempt
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: No token provided or invalid/expired token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: User does not have the customer role
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Store not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.post("/", authenticate, requireRole("customer"), createDebt);

export default router;
