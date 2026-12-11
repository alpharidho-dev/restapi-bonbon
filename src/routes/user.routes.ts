import express from "express";
import {
  getProfile,
  updateFcmToken,
  updateProfile,
} from "../controllers/user.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

const router = express.Router();

/**
 * @openapi
 * /api/users/profile:
 *   get:
 *     summary: Get the authenticated user's profile
 *     description: >-
 *       Mengembalikan data user berdasarkan `req.user.id` dari JWT. Field
 *       `passwordHash` tidak pernah ikut dikirim. Bisa diakses semua role yang
 *       sudah login.
 *     tags:
 *       - Users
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
 *                 status:
 *                   type: string
 *                   example: success
 *                 message:
 *                   type: string
 *                   example: Profile berhasil diambil
 *                 data:
 *                   $ref: '#/components/schemas/User'
 *       401:
 *         description: No token provided or invalid/expired token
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
 *   patch:
 *     summary: Update the authenticated user's profile
 *     description: >-
 *       Memperbarui `name`, `phone`, `consentNetwork`, dan/atau `heirPhone`
 *       milik user yang sedang login. Semua field opsional, tetapi body kosong
 *       dijawab 400. Nomor HP yang sudah dipakai user lain dijawab 409.
 *       `heirPhone` string kosong berarti menghapus nomor ahli waris. Bisa
 *       diakses semua role yang sudah login.
 *     tags:
 *       - Users
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *                 minLength: 3
 *                 maxLength: 100
 *                 example: Budi Santoso
 *               phone:
 *                 type: string
 *                 minLength: 10
 *                 maxLength: 20
 *                 example: "081234567890"
 *               consentNetwork:
 *                 type: boolean
 *                 example: true
 *               heirPhone:
 *                 type: string
 *                 maxLength: 20
 *                 example: "081298765432"
 *     responses:
 *       200:
 *         description: Profile updated successfully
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
 *                   example: Profile berhasil diperbarui
 *                 data:
 *                   $ref: '#/components/schemas/User'
 *       400:
 *         description: Validation failed or empty body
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
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: Phone number already registered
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
/**
 * @openapi
 * /api/users/fcm-token:
 *   patch:
 *     summary: Save the authenticated user's FCM token
 *     description: >-
 *       Menyimpan token perangkat FCM milik user yang sedang login agar
 *       backend bisa mengirim push notification. Token ditimpa setiap kali
 *       perangkat berganti. Body wajib berisi `fcmToken`.
 *     tags:
 *       - Users
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - fcmToken
 *             properties:
 *               fcmToken:
 *                 type: string
 *                 maxLength: 255
 *                 example: dGVzdC1mY20tdG9rZW4
 *     responses:
 *       200:
 *         description: Token saved successfully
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
 *                   example: Token notifikasi berhasil disimpan
 *       400:
 *         description: Validation failed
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
router.patch("/fcm-token", authenticate, updateFcmToken);

router.get("/profile", authenticate, getProfile);
router.patch("/profile", authenticate, updateProfile);

export default router;
