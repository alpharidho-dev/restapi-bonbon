import express from "express";
import {
  createStore,
  getMyStore,
  getStoreByQrToken,
} from "../controllers/store.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { requireRole } from "../middlewares/role.middleware.js";

const router = express.Router();

/**
 * @openapi
 * /api/stores:
 *   post:
 *     summary: Create a store for the authenticated owner
 *     description: >-
 *       Membuat toko baru milik owner yang sedang login (`ownerId` diambil dari
 *       JWT, bukan dari body). `qrCodeToken` di-generate otomatis dengan UUID dan
 *       dipakai customer untuk membuat bon. Satu owner hanya boleh memiliki satu
 *       toko, sehingga pembuatan kedua dijawab 409. Field divalidasi dengan Zod
 *       `createStoreSchema`.
 *     tags:
 *       - Stores
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *             properties:
 *               name:
 *                 type: string
 *                 minLength: 3
 *                 maxLength: 150
 *                 example: Toko Sembako Egie
 *     responses:
 *       201:
 *         description: Store created successfully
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
 *                   example: Toko berhasil dibuat
 *                 data:
 *                   $ref: '#/components/schemas/Store'
 *       400:
 *         description: Validation failed (Zod error)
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
 *         description: User does not have the owner role
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: Owner already has a store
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
router.post("/", authenticate, requireRole("owner"), createStore);

/**
 * @openapi
 * /api/stores/me:
 *   get:
 *     summary: Get the store owned by the authenticated owner
 *     description: >-
 *       Mengembalikan data toko milik owner yang sedang login, termasuk
 *       `qrCodeToken` yang bisa dibagikan ke customer. Hanya role `owner` yang
 *       diizinkan.
 *     tags:
 *       - Stores
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Store fetched successfully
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
 *                   example: Toko berhasil diambil
 *                 data:
 *                   $ref: '#/components/schemas/Store'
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
 *       404:
 *         description: Store not found for this owner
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
router.get("/me", authenticate, requireRole("owner"), getMyStore);

/**
 * @openapi
 * /api/stores/qr/{qrCodeToken}:
 *   get:
 *     summary: Resolve a store by its QR code token (public)
 *     description: >-
 *       Dipakai customer setelah scan QR toko untuk menampilkan nama toko pada
 *       form pengajuan bon. Tidak butuh autentikasi; hanya `name` dan
 *       `qrCodeToken` yang dikembalikan.
 *     tags:
 *       - Stores
 *     parameters:
 *       - in: path
 *         name: qrCodeToken
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Store found
 *       404:
 *         description: Store not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get("/qr/:qrCodeToken", getStoreByQrToken);

export default router;
