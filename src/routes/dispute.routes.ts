import express from "express";
import {
  createDispute,
  getCsDisputes,
  resolveDispute,
} from "../controllers/dispute.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { requireRole } from "../middlewares/role.middleware.js";

// router dipasang di /api/disputes, csRouter dipasang di /api/cs.
const router = express.Router();
export const csRouter = express.Router();

/**
 * @openapi
 * /api/disputes:
 *   post:
 *     summary: Raise a dispute (banding) for a debt
 *     description: >-
 *       Mengajukan banding atas bon berstatus `AKTIF` atau `MACET`. Pelapor harus
 *       customer pemilik bon atau owner pemilik toko terkait; pihak lain dijawab
 *       404. Dispute dibuat dengan status `OPEN` dan status bon diubah menjadi
 *       `SENGKETA` secara atomik (WHERE status IN `AKTIF`,`MACET`), lalu dicatat
 *       ke `debt_events` dengan tipe `DISPUTE_CREATED`. Semua langkah dijalankan
 *       dalam satu transaksi, sehingga banding ganda tidak bisa terjadi.
 *     tags:
 *       - Disputes
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - debtId
 *               - reason
 *             properties:
 *               debtId:
 *                 type: string
 *                 format: uuid
 *                 example: 7c9e6679-7425-40de-944b-e07fc1f90ae7
 *               reason:
 *                 type: string
 *                 minLength: 5
 *                 maxLength: 1000
 *                 example: Barang yang diterima tidak sesuai pesanan
 *     responses:
 *       201:
 *         description: Dispute created successfully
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
 *                   example: Banding berhasil diajukan
 *                 data:
 *                   type: object
 *                   properties:
 *                     dispute:
 *                       $ref: '#/components/schemas/Dispute'
 *                     debt:
 *                       $ref: '#/components/schemas/Debt'
 *       400:
 *         description: Validation failed or debt not in AKTIF/MACET status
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
 *         description: User is not a customer or owner
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Debt not found or user is not a party of the debt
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
router.post("/", authenticate, createDispute);

/**
 * @openapi
 * /api/cs/disputes:
 *   get:
 *     summary: List disputes that are still open or in review
 *     description: >-
 *       Mengembalikan semua dispute berstatus `OPEN` atau `IN_REVIEW` untuk
 *       ditangani CS. Hanya role `cs` yang diizinkan.
 *     tags:
 *       - Disputes
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Disputes fetched successfully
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
 *                   example: Daftar banding berhasil diambil
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Dispute'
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
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
csRouter.get("/disputes", authenticate, requireRole("cs"), getCsDisputes);

/**
 * @openapi
 * /api/cs/disputes/{id}/resolve:
 *   patch:
 *     summary: Resolve a dispute and settle the related debt
 *     description: >-
 *       Menutup dispute berstatus `OPEN`/`IN_REVIEW` menjadi `RESOLVED`, menyimpan
 *       `resolution_note` dan `resolvedBy` (CS yang login), lalu menentukan status
 *       bon berdasarkan `winner`: `CUSTOMER` membuat bon `LUNAS`, `OWNER` membuat
 *       bon `MACET`. Putusan dicatat ke `debt_events` dengan tipe
 *       `DISPUTE_RESOLVED` dalam transaksi yang sama, dan update dispute memakai
 *       WHERE status agar tidak bisa diputus dua kali. Hanya role `cs`.
 *     tags:
 *       - Disputes
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         example: 2f1c8b7e-5d4a-4c3b-9e21-8a7b6c5d4e3f
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - winner
 *               - resolution_note
 *             properties:
 *               winner:
 *                 type: string
 *                 enum:
 *                   - CUSTOMER
 *                   - OWNER
 *                 example: CUSTOMER
 *                 description: CUSTOMER membuat bon LUNAS, OWNER membuat bon MACET
 *               resolution_note:
 *                 type: string
 *                 minLength: 5
 *                 maxLength: 1000
 *                 example: Bukti transfer valid, bon dinyatakan lunas
 *     responses:
 *       200:
 *         description: Dispute resolved successfully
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
 *                   example: Banding selesai, bon dinyatakan lunas
 *                 data:
 *                   type: object
 *                   properties:
 *                     dispute:
 *                       $ref: '#/components/schemas/Dispute'
 *                     debt:
 *                       $ref: '#/components/schemas/Debt'
 *       400:
 *         description: Validation failed, invalid dispute ID, or dispute already resolved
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
 *         description: Dispute not found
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
csRouter.patch(
  "/disputes/:id/resolve",
  authenticate,
  requireRole("cs"),
  resolveDispute,
);

export default router;
