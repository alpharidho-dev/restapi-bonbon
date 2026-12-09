import express, { NextFunction, Request, Response } from "express";
import multer from "multer";
import { uploadImage, upload } from "../controllers/upload.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

const router = express.Router();

/**
 * Membungkus upload.single("image") agar error multer (mis. file >2MB atau
 * tipe file tidak diizinkan) dibalas sebagai JSON 400, bukan error HTML 500.
 */
function uploadSingleImage(req: Request, res: Response, next: NextFunction) {
  upload.single("image")(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      const message =
        error.code === "LIMIT_FILE_SIZE"
          ? "File too large. Maximum size is 2MB"
          : error.message;

      res.status(400).json({ status: "error", message });
      return;
    }

    if (error) {
      res.status(400).json({
        status: "error",
        message:
          error instanceof Error ? error.message : "Invalid file upload",
      });
      return;
    }

    next();
  });
}

/**
 * @openapi
 * /api/upload:
 *   post:
 *     summary: Upload an image to Cloudinary
 *     description: >-
 *       Menerima satu file gambar pada field multipart `image`, lalu
 *       men-stream buffer-nya langsung ke Cloudinary (memoryStorage, tanpa
 *       menyimpan ke disk). Hanya user yang login yang bisa mengunggah.
 *       Tipe yang diizinkan: `image/jpeg`, `image/jpg`, `image/png`, dengan
 *       ukuran maksimal 2MB.
 *     tags:
 *       - Upload
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - image
 *             properties:
 *               image:
 *                 type: string
 *                 format: binary
 *                 description: File gambar (JPEG/PNG, maksimal 2MB)
 *     responses:
 *       200:
 *         description: Image uploaded successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: success
 *                 url:
 *                   type: string
 *                   format: uri
 *                   example: https://res.cloudinary.com/demo/image/upload/v1234567890/bonbon/sample.jpg
 *       400:
 *         description: No file uploaded, file too large, or unsupported file type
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
 *       500:
 *         description: Internal server error or Cloudinary upload failure
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.post("/", authenticate, uploadSingleImage, uploadImage);

export default router;
