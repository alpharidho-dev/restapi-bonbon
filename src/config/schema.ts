import { relations } from "drizzle-orm";
import {
  boolean,
  date,
  decimal,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 100 }).notNull(),
  email: varchar("email", { length: 150 }).notNull().unique(),
  phone: varchar("phone", { length: 20 }).notNull().unique(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  consentNetwork: boolean("consent_network").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  badgeLevel: varchar("badge_level", { length: 20 }),
  isPhoneVerified: boolean("is_phone_verified").notNull().default(false),
  heirPhone: varchar("heir_phone", { length: 20 }),
  // Token perangkat FCM untuk push notification; null bila belum terdaftar.
  fcmToken: varchar("fcm_token", { length: 255 }),
  strikeCount: integer("strike_count").notNull().default(0),
  blockedUntil: timestamp("blocked_until"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 50 }).notNull().unique(),
});

export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.userId, table.roleId] })],
);

export const usersRelations = relations(users, ({ many }) => ({
  userRoles: many(userRoles),
}));

export const rolesRelations = relations(roles, ({ many }) => ({
  userRoles: many(userRoles),
}));

export const userRolesRelations = relations(userRoles, ({ one }) => ({
  user: one(users, {
    fields: [userRoles.userId],
    references: [users.id],
  }),
  role: one(roles, {
    fields: [userRoles.roleId],
    references: [roles.id],
  }),
}));

export const stores = pgTable("stores", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 150 }).notNull(),
  qrCodeToken: varchar("qr_code_token", { length: 100 }).notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const debts = pgTable("debts", {
  id: uuid("id").primaryKey().defaultRandom(),
  storeId: uuid("store_id").notNull(),
  customerId: uuid("customer_id").notNull(),
  amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
  amountPaid: decimal("amount_paid", { precision: 12, scale: 2 })
    .notNull()
    .default("0"),
  status: varchar("status", { length: 50 }).notNull(),
  description: varchar("description", { length: 255 }),
  rejectionReason: varchar("rejection_reason", { length: 500 }),
  dueDate: date("due_date"),
  proofImageUrl: varchar("proof_image_url", { length: 255 }),
  paymentMethod: varchar("payment_method", { length: 20 }),
  note: varchar("note", { length: 255 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Riwayat aksi pada sebuah bon (klaim, verifikasi, cicilan). Tabel ini sudah ada
// di database; kolom dibuat nullable mengikuti kondisi sebenarnya.
export const debtEvents = pgTable("debt_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  debtId: uuid("debt_id").notNull(),
  eventType: varchar("event_type", { length: 50 }).notNull(),
  note: text("note"),
  proofImageUrl: varchar("proof_image_url", { length: 255 }),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

// Banding (dispute) atas sebuah bon. Tabel ini sudah ada di database; constraint
// status-nya hanya mengizinkan OPEN, IN_REVIEW, dan RESOLVED.
export const disputes = pgTable("disputes", {
  id: uuid("id").primaryKey().defaultRandom(),
  debtId: uuid("debt_id").notNull(),
  raisedBy: uuid("raised_by").notNull(),
  reason: text("reason").notNull(),
  status: varchar("status", { length: 50 }).notNull().default("OPEN"),
  resolutionNote: text("resolution_note"),
  resolvedBy: uuid("resolved_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

// Notifikasi per user (mis. hasil verifikasi, banding, atau suspend). Tabel ini
// sudah ada di database; is_read nullable dengan default false.
// `type` nullable agar baris lama (sebelum batching) tetap valid.
// `debt_id` nullable supaya notifikasi lama (dan notif yang tidak terkait bon,
// mis. suspend akun) tetap valid; FE memakainya untuk navigasi ke detail bon.
export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  title: varchar("title", { length: 100 }).notNull(),
  message: text("message").notNull(),
  type: varchar("type", { length: 50 }),
  debtId: uuid("debt_id").references(() => debts.id, { onDelete: "set null" }),
  isRead: boolean("is_read").default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

// Jejak aksi CS terhadap akun user. Tabel ini sudah ada di database; constraint
// action_type hanya mengizinkan SUSPEND, REACTIVATE, dan WARN.
export const accountActions = pgTable("account_actions", {
  id: uuid("id").primaryKey().defaultRandom(),
  targetUserId: uuid("target_user_id").notNull(),
  actionType: varchar("action_type", { length: 50 }).notNull(),
  reason: text("reason").notNull(),
  performedBy: uuid("performed_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});
