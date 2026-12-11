import { Request, Response } from "express";
import multer from "multer";
import type { UploadApiResponse } from "cloudinary";
import cloudinary from "../config/cloudinary.js";

const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2MB
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/jpg"];

// memoryStorage dipakai agar buffer bisa langsung di-stream ke Cloudinary
// tanpa menyentuh disk lokal.
const storage = multer.memoryStorage();

export const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      cb(null, true);
      return;
    }

    cb(new Error("Only .jpeg, .jpg, and .png files are allowed"));
  },
});

function uploadBufferToCloudinary(buffer: Buffer): Promise<UploadApiResponse> {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: "bonbon",
        // Watermark digital "BonBon" di-bake saat upload (SRS 3.3.5) supaya
        // URL yang tersimpan di database sudah ber-watermark.
        transformation: [
          {
            overlay: {
              font_family: "Arial",
              font_size: 36,
              font_weight: "bold",
              text: "BonBon",
            },
            color: "#FFFFFF",
            opacity: 60,
            gravity: "south_east",
            x: 16,
            y: 16,
          },
        ],
      },
      (error, result) => {
        if (error || !result) {
          reject(error ?? new Error("Cloudinary upload failed"));
          return;
        }

        resolve(result);
      },
    );

    uploadStream.end(buffer);
  });
}

export async function uploadImage(req: Request, res: Response) {
  try {
    const file = req.file;

    if (!file) {
      return res.status(400).json({
        status: "error",
        message: "No file uploaded",
      });
    }

    const result = await uploadBufferToCloudinary(file.buffer);

    return res.status(200).json({
      status: "success",
      url: result.secure_url,
    });
  } catch (error) {
    console.error("Upload image failed:", error);
    return res.status(500).json({
      status: "error",
      message: "Failed to upload image",
    });
  }
}
