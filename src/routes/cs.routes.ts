import express from "express";
import { investigateAml, suspendUser } from "../controllers/cs.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { requireRole } from "../middlewares/role.middleware.js";

// Dipasang di /api/cs.
const router = express.Router();

/**
 * @openapi
 * /api/cs/users/{id}/suspend:
 *   patch:
 *     summary: Suspend a user account
 *     description: >-
 *       Menonaktifkan akun target (`isActive = false`) dan mencatat aksi ke
 *       `account_actions` dengan tipe `SUSPEND`, alasan dari body, dan
 *       `performed_by` = CS yang login. Hanya role `cs`. CS tidak bisa
 *       menangguhkan akunnya sendiri. Akun yang sudah nonaktif dijawab 400.
 *     tags:
 *       - CS
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: ID user yang akan ditangguhkan
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - reason
 *             properties:
 *               reason:
 *                 type: string
 *                 minLength: 5
 *                 maxLength: 1000
 *                 example: Melanggar aturan komunitas berulang kali
 *     responses:
 *       200:
 *         description: User suspended successfully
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
 *                   example: Akun berhasil ditangguhkan
 *                 data:
 *                   type: object
 *                   properties:
 *                     user:
 *                       $ref: '#/components/schemas/User'
 *                     action:
 *                       $ref: '#/components/schemas/AccountAction'
 *       400:
 *         description: Validation failed, own account, or account already inactive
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
 *         description: User does not have the cs role
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: User not found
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
router.patch("/users/:id/suspend", authenticate, requireRole("cs"), suspendUser);

/**
 * @openapi
 * /api/cs/debts/{id}/aml:
 *   patch:
 *     summary: Decide an AML investigation result for a debt
 *     description: >-
 *       Menyelesaikan investigasi AML pada bon berstatus `PENDING_INVESTIGATION`.
 *       `decision: SAFE` mengubah bon menjadi `LUNAS`, sedangkan
 *       `decision: MONEY_LAUNDERING` mengubahnya menjadi `MACET`. Keputusan dan
 *       catatan dicatat ke `debt_events` (`AML_CLEARED` / `AML_FLAGGED`) dalam
 *       transaksi yang sama, dan kondisi status diulang di WHERE agar bon tidak
 *       diputus dua kali. Hanya role `cs`.
 *     tags:
 *       - CS
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: ID bon yang sedang diinvestigasi
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - decision
 *             properties:
 *               decision:
 *                 type: string
 *                 enum:
 *                   - SAFE
 *                   - MONEY_LAUNDERING
 *                 example: SAFE
 *               note:
 *                 type: string
 *                 maxLength: 1000
 *                 example: Aliran dana sesuai dengan riwayat transaksi toko
 *     responses:
 *       200:
 *         description: AML investigation resolved successfully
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
 *                   example: Investigasi selesai, bon dinyatakan lunas
 *                 data:
 *                   type: object
 *                   properties:
 *                     debt:
 *                       $ref: '#/components/schemas/Debt'
 *                     event:
 *                       type: object
 *                       properties:
 *                         id:
 *                           type: string
 *                           format: uuid
 *                         eventType:
 *                           type: string
 *                           example: AML_CLEARED
 *       400:
 *         description: Validation failed or debt is not in PENDING_INVESTIGATION status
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
 *         description: User does not have the cs role
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Debt not found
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
router.patch(
  "/debts/:id/aml",
  authenticate,
  requireRole("cs"),
  investigateAml,
);

export default router;
