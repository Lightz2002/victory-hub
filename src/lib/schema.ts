import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

// All money is stored as INTEGER rupiah. Never float, never decimal.
// Dates use { mode: "string" } ("YYYY-MM-DD") to avoid timezone surprises.

export const groups = pgTable("groups", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 20 }).notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const bills = pgTable(
  "bills",
  {
    id: serial("id").primaryKey(),
    billDate: date("bill_date", { mode: "string" }).notNull(), // when the meal happened
    paidByGroupId: integer("paid_by_group_id")
      .notNull()
      .references(() => groups.id),
    note: text("note"),
    // Will point at the Better Auth user id (a string) once auth is added.
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    voidedAt: timestamp("voided_at", { withTimezone: true }), // never hard-delete
  },
  (t) => [index("bills_paid_by_idx").on(t.paidByGroupId), index("bills_date_idx").on(t.billDate)],
);

export const billLines = pgTable(
  "bill_lines",
  {
    id: serial("id").primaryKey(),
    billId: integer("bill_id")
      .notNull()
      .references(() => bills.id, { onDelete: "cascade" }),
    // name and unit_price are snapshots: they never change when a catalog changes.
    name: varchar("name", { length: 255 }).notNull(),
    quantity: integer("quantity").notNull(),
    unitPrice: integer("unit_price").notNull(), // rupiah
  },
  (t) => [
    index("bill_lines_bill_idx").on(t.billId),
    check("bill_lines_quantity_positive", sql`${t.quantity} > 0`),
    check("bill_lines_price_not_negative", sql`${t.unitPrice} >= 0`),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: serial("id").primaryKey(),
    fromGroupId: integer("from_group_id")
      .notNull()
      .references(() => groups.id),
    toGroupId: integer("to_group_id")
      .notNull()
      .references(() => groups.id),
    amount: integer("amount").notNull(), // rupiah
    paidAt: date("paid_at", { mode: "string" }).notNull(),
    note: text("note"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
  },
  (t) => [
    index("payments_from_idx").on(t.fromGroupId),
    index("payments_to_idx").on(t.toGroupId),
    check("payments_amount_positive", sql`${t.amount} > 0`),
    check("payments_different_groups", sql`${t.fromGroupId} <> ${t.toGroupId}`),
  ],
);
