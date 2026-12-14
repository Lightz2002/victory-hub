import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { billLines, bills, groups, payments } from "./schema";
import type * as schema from "./schema";
import { pairBalances, type Bill, type Debt, type Payment } from "./split";

// Works with both the real node-postgres db and the in-memory PGlite db used in tests.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyDb = PgDatabase<any, typeof schema>;

export type Group = { id: number; name: string };

export async function listGroups(db: AnyDb): Promise<Group[]> {
  return db.select({ id: groups.id, name: groups.name }).from(groups).orderBy(asc(groups.id));
}

// Bill total = SUM(quantity * unit_price), computed by the database in one query.
// bigint cast so a big bill can never overflow a 32-bit integer.
const lineTotal = sql<string>`coalesce(sum(${billLines.quantity}::bigint * ${billLines.unitPrice}::bigint), 0)::bigint`;

// Everything pairBalances needs, loaded in two small queries (no N+1).
export async function loadLedgerInputs(db: AnyDb): Promise<{ bills: Bill[]; payments: Payment[] }> {
  const billRows = await db
    .select({
      paidByGroupId: bills.paidByGroupId,
      voidedAt: bills.voidedAt,
      total: lineTotal,
    })
    .from(bills)
    .leftJoin(billLines, eq(billLines.billId, bills.id))
    .groupBy(bills.id);

  const paymentRows = await db
    .select({
      fromGroupId: payments.fromGroupId,
      toGroupId: payments.toGroupId,
      amount: payments.amount,
      voidedAt: payments.voidedAt,
    })
    .from(payments);

  return {
    bills: billRows.map((b) => ({
      paidByGroupId: b.paidByGroupId,
      total: Number(b.total),
      voided: b.voidedAt !== null,
    })),
    payments: paymentRows.map((p) => ({
      fromGroupId: p.fromGroupId,
      toGroupId: p.toGroupId,
      amount: p.amount,
      voided: p.voidedAt !== null,
    })),
  };
}

// The split is calculated here, on read. Nothing about shares is stored.
export async function getDebts(db: AnyDb): Promise<Debt[]> {
  const [groupRows, inputs] = await Promise.all([listGroups(db), loadLedgerInputs(db)]);
  return pairBalances(inputs.bills, inputs.payments, groupRows.map((g) => g.id));
}

export type BillView = {
  id: number;
  billDate: string;
  note: string | null;
  paidByGroupId: number;
  paidByName: string;
  total: number;
  lines: { id: number; name: string; quantity: number; unitPrice: number }[];
};

// Active (non-voided) bills, newest first, with their lines.
export async function listBills(db: AnyDb): Promise<BillView[]> {
  const billRows = await db
    .select({
      id: bills.id,
      billDate: bills.billDate,
      note: bills.note,
      paidByGroupId: bills.paidByGroupId,
      paidByName: groups.name,
    })
    .from(bills)
    .innerJoin(groups, eq(groups.id, bills.paidByGroupId))
    .where(sql`${bills.voidedAt} is null`)
    .orderBy(desc(bills.billDate), desc(bills.id));

  if (billRows.length === 0) return [];

  const lineRows = await db
    .select()
    .from(billLines)
    .where(inArray(billLines.billId, billRows.map((b) => b.id)))
    .orderBy(asc(billLines.id));

  return billRows.map((b) => {
    const lines = lineRows
      .filter((l) => l.billId === b.id)
      .map((l) => ({ id: l.id, name: l.name, quantity: l.quantity, unitPrice: l.unitPrice }));
    const total = lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
    return { ...b, lines, total };
  });
}

export type PaymentView = {
  id: number;
  paidAt: string;
  fromGroupId: number;
  toGroupId: number;
  amount: number;
  note: string | null;
};

export async function listPayments(db: AnyDb): Promise<PaymentView[]> {
  return db
    .select({
      id: payments.id,
      paidAt: payments.paidAt,
      fromGroupId: payments.fromGroupId,
      toGroupId: payments.toGroupId,
      amount: payments.amount,
      note: payments.note,
    })
    .from(payments)
    .where(sql`${payments.voidedAt} is null`)
    .orderBy(desc(payments.paidAt), desc(payments.id));
}
