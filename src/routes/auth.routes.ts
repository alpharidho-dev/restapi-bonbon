import express from "express";
import {
  register,
  login,
  upgradeToOwner,
} from "../controllers/auth.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

const router = express.Router();

/**
 * @openapi
 * /api/auth/register:
 *   post:
 *     summary: Register a new BonBon user
 *     description: >
 *       Membuat akun baru. `name` opsional — jika tidak dikirim, diambil dari
 *       prefix email sebelum simbol "@". Field divalidasi dengan Zod `registerSchema`.
 *     tags:
 *       - Auth
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - phone
 *               - password
 *             properties:
 *               name:
 *                 type: string
 *                 minLength: 3
 *                 example: Budi Santoso
 *               email:
 *                 type: string
 *                 format: email
 *                 example: budi@example.com
 *               phone:
 *                 type: string
 *                 minLength: 10
 *                 example: "081234567890"
 *               password:
 *                 type: string
 *                 minLength: 6
 *                 example: rahasia123
 *     responses:
 *       201:
 *         description: User registered successfully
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
 *                   example: User registered successfully
 *                 data:
 *                   $ref: '#/components/schemas/User'
 *       400:
 *         description: Validation failed (Zod error)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: Email is already registered
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: >-
 *           Terlalu banyak percobaan dari IP yang sama (rate limit: maksimal 5
 *           request per menit). Coba lagi setelah window 1 menit berakhir.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: error
 *                 message:
 *                   type: string
 *                   example: Terlalu banyak percobaan. Silakan coba lagi dalam 1 menit.
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.post("/register", register);

/**
 * @openapi
 * /api/auth/login:
 *   post:
 *     summary: Login and obtain a JWT token
 *     description: >
 *       Memvalidasi kredensial dengan Zod `loginSchema`, mencocokkan password
 *       dengan bcrypt, lalu mengembalikan JWT yang berlaku 24 jam.
 *     tags:
 *       - Auth
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *                 example: budi@example.com
 *               password:
 *                 type: string
 *                 minLength: 6
 *                 example: rahasia123
 *     responses:
 *       200:
 *         description: Login successful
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
 *                   example: Login successful
 *                 data:
 *                   type: object
 *                   properties:
 *                     token:
 *                       type: string
 *                       example: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
 *                     user:
 *                       $ref: '#/components/schemas/User'
 *       400:
 *         description: Validation failed (Zod error)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Invalid email or password
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: >-
 *           Terlalu banyak percobaan login dari IP yang sama (rate limit:
 *           maksimal 5 request per menit). Coba lagi setelah window berakhir.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: error
 *                 message:
 *                   type: string
 *                   example: Terlalu banyak percobaan. Silakan coba lagi dalam 1 menit.
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.post("/login", login);

/**
 * @openapi
 * /api/auth/upgrade-owner:
 *   post:
 *     summary: Upgrade akun customer menjadi owner
 *     description: >
 *       Menambahkan role `owner` ke akun yang sedang login tanpa menghapus
 *       role `customer`. Endpoint idempoten: pemanggilan ulang tidak membuat
 *       baris `user_roles` duplikat. Token yang sedang dipakai tetap berlaku
 *       karena middleware memuat ulang role dari database.
 *     tags:
 *       - Auth
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Role owner sudah aktif pada akun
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
 *                   example: Akun berhasil diupgrade menjadi owner
 *                 data:
 *                   type: object
 *                   properties:
 *                     roles:
 *                       type: array
 *                       items:
 *                         type: string
 *                       example: ["customer", "owner"]
 *       401:
 *         description: Token tidak ada atau tidak valid
 *       500:
 *         description: Role owner belum di-seed atau kesalahan server
 */
router.post("/upgrade-owner", authenticate, upgradeToOwner);

export default router;
