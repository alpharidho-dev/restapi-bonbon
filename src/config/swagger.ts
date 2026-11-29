import swaggerJsdoc from "swagger-jsdoc";

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "BonBon API",
      version: "1.0.0",
    },
    servers: [
      {
        url: "http://localhost:3000",
      },
    ],
    tags: [
      { name: "Auth", description: "Register dan login" },
      { name: "Profile", description: "Data user dari JWT" },
      { name: "Owner", description: "Endpoint khusus role owner" },
      { name: "CS", description: "Endpoint khusus role cs" },
      { name: "Debts", description: "Pembuatan bon oleh customer" },
      { name: "Disputes", description: "Banding (sengketa) bon dan penanganan CS" },
      { name: "Stores", description: "Toko milik owner" },
      { name: "Users", description: "Profil user yang sedang login" },
      { name: "Upload", description: "Upload gambar ke Cloudinary" },
      { name: "Notifications", description: "Notifikasi milik user yang login" },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
      },
      schemas: {
        User: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            name: { type: "string" },
            email: { type: "string", format: "email" },
            phone: { type: "string" },
            roles: {
              type: "array",
              items: { type: "string" },
              example: ["customer"],
            },
            consentNetwork: { type: "boolean" },
            isActive: { type: "boolean" },
            badgeLevel: { type: "string", nullable: true },
            isPhoneVerified: { type: "boolean" },
            heirPhone: { type: "string", nullable: true },
            strikeCount: { type: "integer" },
            blockedUntil: { type: "string", format: "date-time", nullable: true },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        Debt: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            storeId: { type: "string", format: "uuid" },
            customerId: { type: "string", format: "uuid" },
            amount: { type: "string", example: "150000.00" },
            amountPaid: { type: "string", example: "0.00" },
            status: { type: "string", example: "MENUNGGU" },
            description: { type: "string", nullable: true },
            rejectionReason: { type: "string", nullable: true },
            dueDate: { type: "string", format: "date", nullable: true },
            proofImageUrl: { type: "string", nullable: true },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
          },
        },
        Store: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            ownerId: { type: "string", format: "uuid" },
            name: { type: "string", example: "Toko Sembako Egie" },
            qrCodeToken: {
              type: "string",
              example: "3f1b6f0a-9c1e-4f7a-b2d4-1a2b3c4d5e6f",
            },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        Notification: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            userId: { type: "string", format: "uuid" },
            title: { type: "string" },
            message: { type: "string" },
            isRead: { type: "boolean", nullable: true, example: false },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        DebtEvent: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            debtId: { type: "string", format: "uuid" },
            eventType: { type: "string", example: "PARTIAL_PAYMENT" },
            note: { type: "string", nullable: true },
            proofImageUrl: { type: "string", nullable: true },
            createdBy: { type: "string", format: "uuid", nullable: true },
            createdAt: { type: "string", format: "date-time", nullable: true },
          },
        },
        AccountAction: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            targetUserId: { type: "string", format: "uuid" },
            actionType: {
              type: "string",
              enum: ["SUSPEND", "REACTIVATE", "WARN"],
              example: "SUSPEND",
            },
            reason: { type: "string" },
            performedBy: { type: "string", format: "uuid" },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        Dispute: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            debtId: { type: "string", format: "uuid" },
            raisedBy: { type: "string", format: "uuid" },
            reason: { type: "string" },
            status: {
              type: "string",
              enum: ["OPEN", "IN_REVIEW", "RESOLVED"],
              example: "OPEN",
            },
            resolutionNote: { type: "string", nullable: true },
            resolvedBy: { type: "string", format: "uuid", nullable: true },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        ErrorResponse: {
          type: "object",
          properties: {
            status: { type: "string", example: "error" },
            message: { type: "string", example: "Validation failed" },
            errors: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  field: { type: "string" },
                  message: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
  },
  // src/index.ts ikut di-scan karena dokumentasi GET /api/profile ada di sana.
  apis: ["./src/routes/*.ts", "./src/index.ts"],
};

export const swaggerSpec = swaggerJsdoc(options);

export default swaggerSpec;
