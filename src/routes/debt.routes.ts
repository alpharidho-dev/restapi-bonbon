import express from "express";
import {
  addPartialPayment,
  approveDebt,
  claimPayment,
  confirmReceived,
  createDebt,
  getCustomerDebts,
  getDebtEvents,
  getOwnerAllDebts,
  getOwnerDebts,
  rejectDebt,
  verifyPayment,
} from "../controllers/debt.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";
import { requireRole } from "../middlewares/role.middleware.js";

const router = express.Router();

/**
 * @openapi
 * /api/debts:
 *   post:
 *     summary: Create a new debt (bon) as a customer
 *     description: >
 *       Membuat bon baru dengan status `MENUNGGU`. Toko di-resolve dari
 *       `qrCodeToken` (bukan `storeId` mentah). Hanya role `customer` yang
 *       diizinkan. Endpoint menolak (400) bila token QR menunjuk ke toko milik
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
 *               - qrCodeToken
 *               - amount
 *             properties:
 *               qrCodeToken:
 *                 type: string
 *                 maxLength: 100
 *                 example: 3f1b6f0a9c1e4f7ab2d41a2b3c4d5e6f
 *                 description: Token QR unik milik toko tujuan bon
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
 *                 description: Harus tanggal kalender valid berformat YYYY-MM-DD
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

/**
 * @openapi
 * /api/debts/customer:
 *   get:
 *     summary: List all debts owned by the authenticated customer
 *     description: >-
 *       Dipakai dashboard customer. Setiap baris sudah menyertakan `storeName`
 *       hasil join ke tabel `stores`, diurutkan dari yang terbaru.
 *     tags:
 *       - Debts
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Debts fetched successfully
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
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get(
  "/customer",
  authenticate,
  requireRole("customer"),
  getCustomerDebts,
);

/**
 * @openapi
 * /api/debts/owner/inbox:
 *   get:
 *     summary: List inbox debts for the authenticated owner
 *     description: >
 *       Mengembalikan bon berstatus `MENUNGGU` (pengajuan baru) dan
 *       `VERIFIKASI` (klaim pembayaran menunggu verifikasi) pada toko milik
 *       owner yang login. Multi-tenant isolation: owner tidak bisa melihat bon
 *       dari toko lain. Hanya role `owner` yang diizinkan.
 *     tags:
 *       - Debts
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Inbox debts fetched successfully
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
 *                   example: Daftar bon masuk berhasil diambil
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Debt'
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
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get("/owner/inbox", authenticate, requireRole("owner"), getOwnerDebts);

/**
 * @openapi
 * /api/debts/owner/all:
 *   get:
 *     summary: List all debts of the authenticated owner's stores
 *     description: >
 *       Dipakai dashboard owner untuk mengelompokkan bon ke tab Pengajuan,
 *       Berjalan, dan Riwayat. Mengembalikan SELURUH bon pada toko milik owner
 *       yang login tanpa filter status, diurutkan dari yang terbaru. Setiap
 *       baris sudah menyertakan `storeName` dan `customerName` hasil join.
 *       Multi-tenant isolation: owner tidak bisa melihat bon dari toko lain.
 *       Hanya role `owner` yang diizinkan.
 *     tags:
 *       - Debts
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: All owner debts fetched successfully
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
 *                   example: Daftar seluruh bon berhasil diambil
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Debt'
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
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get("/owner/all", authenticate, requireRole("owner"), getOwnerAllDebts);

/**
 * @openapi
 * /api/debts/{id}/approve:
 *   patch:
 *     summary: Approve a pending debt
 *     description: >
 *       Mengubah status bon dari `MENUNGGU` menjadi `DISETUJUI` dan menyimpan
 *       `dueDate` yang dikirim owner. `dueDate` wajib 7-90 hari dari hari ini;
 *       di luar rentang itu dijawab 400 dengan pesan
 *       "Due date harus 7-90 hari dari hari ini". Bon hanya bisa diubah oleh
 *       owner pemilik toko terkait; bon milik toko lain dijawab 404 agar
 *       keberadaannya tidak bocor. Hanya role `owner` yang diizinkan.
 *     tags:
 *       - Debts
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         example: 7c9e6679-7425-40de-944b-e07fc1f90ae7
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - dueDate
 *             properties:
 *               dueDate:
 *                 type: string
 *                 format: date
 *                 example: "2026-12-31"
 *                 description: Harus 7-90 hari dari hari ini (YYYY-MM-DD)
 *     responses:
 *       200:
 *         description: Debt approved successfully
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
 *                   example: Bon berhasil disetujui
 *                 data:
 *                   $ref: '#/components/schemas/Debt'
 *       400:
 *         description: Invalid debt ID, invalid due date range, or debt already processed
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
 *       404:
 *         description: Debt not found or not owned by this owner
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
router.patch("/:id/approve", authenticate, requireRole("owner"), approveDebt);

/**
 * @openapi
 * /api/debts/{id}/reject:
 *   patch:
 *     summary: Reject a pending debt with a reason
 *     description: >
 *       Mengubah status bon dari `MENUNGGU` menjadi `DITOLAK` dan menyimpan
 *       `rejection_reason`. Bon hanya bisa diubah oleh owner pemilik toko
 *       terkait; bon milik toko lain dijawab 404. Hanya role `owner` yang
 *       diizinkan.
 *     tags:
 *       - Debts
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         example: 7c9e6679-7425-40de-944b-e07fc1f90ae7
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - rejection_reason
 *             properties:
 *               rejection_reason:
 *                 type: string
 *                 minLength: 5
 *                 maxLength: 500
 *                 example: Data pelanggan tidak lengkap
 *     responses:
 *       200:
 *         description: Debt rejected successfully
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
 *                   example: Bon berhasil ditolak
 *                 data:
 *                   $ref: '#/components/schemas/Debt'
 *       400:
 *         description: Validation failed, invalid debt ID, or debt already processed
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
 *       404:
 *         description: Debt not found or not owned by this owner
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
router.patch("/:id/reject", authenticate, requireRole("owner"), rejectDebt);

/**
 * @openapi
 * /api/debts/{id}/confirm:
 *   patch:
 *     summary: Confirm that the goods for an approved debt were received
 *     description: >
 *       Mengubah status bon dari `DISETUJUI` menjadi `AKTIF` setelah customer
 *       mengonfirmasi barang sudah diterima. Bon hanya bisa dikonfirmasi oleh
 *       customer pemilik bon; bon milik customer lain dijawab 404 agar
 *       keberadaannya tidak bocor. Update bersifat atomik (WHERE status =
 *       `DISETUJUI`), sehingga konfirmasi ganda dijawab 400. Hanya role
 *       `customer` yang diizinkan.
 *     tags:
 *       - Debts
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         example: 7c9e6679-7425-40de-944b-e07fc1f90ae7
 *     responses:
 *       200:
 *         description: Debt confirmed successfully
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
 *                   example: Barang berhasil dikonfirmasi diterima
 *                 data:
 *                   $ref: '#/components/schemas/Debt'
 *       400:
 *         description: Invalid debt ID or debt not in DISETUJUI status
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
 *         description: Debt not found or not owned by this customer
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
router.patch("/:id/confirm", authenticate, requireRole("customer"), confirmReceived);

/**
 * @openapi
 * /api/debts/{id}/claim:
 *   patch:
 *     summary: Claim that an active debt has been paid
 *     description: >
 *       Mengubah status bon dari `AKTIF` menjadi `VERIFIKASI` dan menyimpan
 *       `proof_image_url` bukti pembayaran. Deteksi AML otomatis: bila nominal
 *       bon di atas Rp 2.000.000, status diubah menjadi `PENDING_INVESTIGATION`
 *       untuk diperiksa CS, bukan langsung masuk antrean verifikasi owner. Bon hanya bisa diklaim oleh
 *       customer pemilik bon; bon milik customer lain dijawab 404 agar
 *       keberadaannya tidak bocor. Bon yang statusnya bukan `AKTIF` dijawab
 *       400. Update bersifat atomik (WHERE status = `AKTIF`), sehingga klaim
 *       ganda tidak bisa menimpa status lain. Hanya role `customer` yang
 *       diizinkan.
 *     tags:
 *       - Debts
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         example: 7c9e6679-7425-40de-944b-e07fc1f90ae7
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - payment_method
 *               - proof_image_url
 *             properties:
 *               payment_method:
 *                 type: string
 *                 enum:
 *                   - TRANSFER
 *                   - CASH
 *                 example: TRANSFER
 *               proof_image_url:
 *                 type: string
 *                 format: uri
 *                 maxLength: 255
 *                 example: https://res.cloudinary.com/daqds0h2k/image/upload/bonbon/bukti.png
 *               note:
 *                 type: string
 *                 maxLength: 255
 *                 example: Transfer via BCA a/n Budi
 *     responses:
 *       200:
 *         description: Payment claim submitted successfully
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
 *                   example: Klaim pembayaran berhasil dikirim, menunggu verifikasi
 *                 data:
 *                   $ref: '#/components/schemas/Debt'
 *       400:
 *         description: Validation failed, invalid debt ID, or debt not in AKTIF status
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
 *         description: Debt not found or not owned by this customer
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
router.patch("/:id/claim", authenticate, requireRole("customer"), claimPayment);

/**
 * @openapi
 * /api/debts/{id}/verify:
 *   patch:
 *     summary: Verify (approve or reject) a customer's payment claim
 *     description: >-
 *       Memproses bon berstatus `VERIFIKASI`. `APPROVE` mengubah status menjadi
 *       `LUNAS` dan menyetel `amountPaid` sama dengan `amount`. `REJECT`
 *       mengembalikan status ke `AKTIF` dan mengosongkan `proofImageUrl`
 *       sehingga customer harus mengunggah bukti baru; `reason` wajib diisi.
 *       Update bersifat atomik (WHERE status = `VERIFIKASI`) dan mencatat
 *       `debt_events` (`PAYMENT_APPROVED` / `PAYMENT_REJECTED`) dalam transaksi
 *       yang sama. Bon milik toko lain dijawab 404. Hanya role `owner`.
 *     tags:
 *       - Debts
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         example: 7c9e6679-7425-40de-944b-e07fc1f90ae7
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - action
 *             properties:
 *               action:
 *                 type: string
 *                 enum:
 *                   - APPROVE
 *                   - REJECT
 *                 example: APPROVE
 *               reason:
 *                 type: string
 *                 maxLength: 500
 *                 description: Wajib diisi bila action REJECT
 *                 example: Bukti transfer tidak terbaca
 *     responses:
 *       200:
 *         description: Payment verified successfully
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
 *                   example: Pembayaran berhasil diverifikasi, bon lunas
 *                 data:
 *                   $ref: '#/components/schemas/Debt'
 *       400:
 *         description: Validation failed, invalid debt ID, or debt not in VERIFIKASI status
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
 *       404:
 *         description: Debt not found or not owned by this owner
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
router.patch("/:id/verify", authenticate, requireRole("owner"), verifyPayment);

/**
 * @openapi
 * /api/debts/{id}/partial:
 *   post:
 *     summary: Record a partial (installment) payment for an active debt
 *     description: >-
 *       Menambahkan `amount` ke `amount_paid` sebuah bon berstatus `AKTIF`.
 *       Cicilan yang melebihi sisa tagihan dijawab 400 dengan pesan
 *       "Cicilan melebihi sisa tagihan". Bila
 *       total `amount_paid` mencapai atau melewati `amount`, status bon otomatis
 *       menjadi `LUNAS`. Penjumlahan dan penentuan status dilakukan dalam satu
 *       statement SQL (atomic), lalu aksi dicatat ke `debt_events` dengan tipe
 *       `PARTIAL_PAYMENT` dalam transaksi yang sama. Bon milik toko lain
 *       dijawab 404. Hanya role `owner`.
 *     tags:
 *       - Debts
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         example: 7c9e6679-7425-40de-944b-e07fc1f90ae7
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - amount
 *             properties:
 *               amount:
 *                 type: number
 *                 minimum: 1
 *                 example: 50000
 *               note:
 *                 type: string
 *                 maxLength: 255
 *                 example: Cicilan pertama tunai
 *     responses:
 *       200:
 *         description: Partial payment recorded successfully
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
 *                   example: Pembayaran sebagian berhasil dicatat
 *                 data:
 *                   $ref: '#/components/schemas/Debt'
 *       400:
 *         description: >-
 *           Validation failed, invalid debt ID, debt not in AKTIF status, atau
 *           cicilan melebihi sisa tagihan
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
 *       404:
 *         description: Debt not found or not owned by this owner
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
router.post("/:id/partial", authenticate, requireRole("owner"), addPartialPayment);

/**
 * @openapi
 * /api/debts/{id}/events:
 *   get:
 *     summary: Get audit trail (debt events) of a debt
 *     description: >-
 *       Mengambil seluruh baris `debt_events` untuk satu bon, diurutkan dari yang
 *       paling lama (kronologis). Boleh diakses CS, customer pemilik bon, dan
 *       owner pemilik toko. Pengguna lain dijawab 403 dan bon yang tidak ada
 *       dijawab 404.
 *     tags:
 *       - Debts
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: ID bon
 *     responses:
 *       200:
 *         description: Debt events fetched successfully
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
 *                   example: Riwayat bon berhasil diambil
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/DebtEvent'
 *       400:
 *         description: Invalid debt ID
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
 *         description: User is not CS nor a party of the debt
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
router.get("/:id/events", authenticate, getDebtEvents);

export default router;
