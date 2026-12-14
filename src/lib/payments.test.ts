import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDebts, listPayments } from "./queries";
import {
  MAX_PAYMENT,
  PaymentError,
  recordPayment,
  voidPayment,
  type NewPaymentInput,
} from "./record-payment";
import { payments } from "./schema";
import * as schema from "./schema";
import { seedSampleData } from "./seed-data";
import type { Debt } from "./split";

// Real migration and real SQL against an in-memory Postgres, like ledger.test.ts.
// One instance for the whole file; each test starts from the same seeded ledger.
const client = new PGlite();
const db = drizzle(client, { schema });

beforeAll(async () => {
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
});

beforeEach(async () => {
  await db.execute(sql`truncate table payments, bill_lines, bills, groups restart identity cascade`);
  await seedSampleData(db);
});

// After seeding: A=1, B=2, C=3.
const seededDebts: Debt[] = [
  { from: 1, to: 2, amount: 20_333 },
  { from: 1, to: 3, amount: 5_668 },
  { from: 2, to: 3, amount: 25_333 },
];

const paymentCount = async () => (await db.select().from(payments)).length;

const netSum = (debts: Debt[]) => {
  const net = new Map<number, number>();
  for (const d of debts) {
    net.set(d.from, (net.get(d.from) ?? 0) - d.amount);
    net.set(d.to, (net.get(d.to) ?? 0) + d.amount);
  }
  return [...net.values()].reduce((a, b) => a + b, 0);
};

async function expectRejected(input: NewPaymentInput): Promise<PaymentError> {
  const debtsBefore = await getDebts(db);
  const countBefore = await paymentCount();

  let error: unknown;
  try {
    await recordPayment(db, input);
  } catch (err) {
    error = err;
  }
  expect(error).toBeInstanceOf(PaymentError);

  expect(await getDebts(db)).toEqual(debtsBefore);
  expect(await paymentCount()).toBe(countBefore);
  return error as PaymentError;
}

describe("the seeded ledger", () => {
  it("starts from the hand-calculated debts", async () => {
    expect(await getDebts(db)).toEqual(seededDebts);
  });
});

describe("recordPayment", () => {
  it("reduces the debt by exactly the amount paid", async () => {
    await recordPayment(db, { fromGroupId: 1, toGroupId: 2, amount: 10_000, paidAt: "2026-12-10" });

    expect(await getDebts(db)).toEqual([
      { from: 1, to: 2, amount: 10_333 },
      { from: 1, to: 3, amount: 5_668 },
      { from: 2, to: 3, amount: 25_333 },
    ]);
  });

  it("removes a debt when paid in full", async () => {
    await recordPayment(db, { fromGroupId: 1, toGroupId: 2, amount: 20_333, paidAt: "2026-12-10" });

    expect(await getDebts(db)).toEqual([
      { from: 1, to: 3, amount: 5_668 },
      { from: 2, to: 3, amount: 25_333 },
    ]);
  });

  it("accumulates partial payments", async () => {
    await recordPayment(db, { fromGroupId: 2, toGroupId: 3, amount: 10_000, paidAt: "2026-12-10" });
    await recordPayment(db, { fromGroupId: 2, toGroupId: 3, amount: 15_333, paidAt: "2026-12-11" });

    expect(await getDebts(db)).toEqual([
      { from: 1, to: 2, amount: 20_333 },
      { from: 1, to: 3, amount: 5_668 },
    ]);
  });

  it("settles everything when all three debts are paid", async () => {
    await recordPayment(db, { fromGroupId: 1, toGroupId: 2, amount: 20_333, paidAt: "2026-12-10" });
    await recordPayment(db, { fromGroupId: 1, toGroupId: 3, amount: 5_668, paidAt: "2026-12-10" });
    await recordPayment(db, { fromGroupId: 2, toGroupId: 3, amount: 25_333, paidAt: "2026-12-10" });

    expect(await getDebts(db)).toEqual([]);
  });

  it("keeps the overall net position at zero", async () => {
    await recordPayment(db, { fromGroupId: 1, toGroupId: 2, amount: 10_000, paidAt: "2026-12-10" });
    await recordPayment(db, { fromGroupId: 2, toGroupId: 3, amount: 5_000, paidAt: "2026-12-11" });

    expect(netSum(await getDebts(db))).toBe(0);
  });

  it("appears in listPayments with its note", async () => {
    await recordPayment(db, {
      fromGroupId: 1,
      toGroupId: 2,
      amount: 10_000,
      paidAt: "2026-12-10",
      note: "Cicil",
    });

    const list = await listPayments(db);
    expect(list.find((p) => p.note === "Cicil")).toMatchObject({
      fromGroupId: 1,
      toGroupId: 2,
      amount: 10_000,
      paidAt: "2026-12-10",
    });
  });

  it("rejects more than the debt and leaves the ledger unchanged", async () => {
    const error = await expectRejected({
      fromGroupId: 2,
      toGroupId: 3,
      amount: 30_000,
      paidAt: "2026-12-10",
    });
    expect(error.message).toMatch(/only owes/);
    expect(error.message).toMatch(/too much/);
  });

  it("rejects one rupiah too much but accepts the exact debt", async () => {
    await expectRejected({ fromGroupId: 2, toGroupId: 3, amount: 25_334, paidAt: "2026-12-10" });

    await recordPayment(db, { fromGroupId: 2, toGroupId: 3, amount: 25_333, paidAt: "2026-12-10" });
    expect((await getDebts(db)).some((d) => d.from === 2 && d.to === 3)).toBe(false);
  });

  it("rejects a payment in the wrong direction", async () => {
    const error = await expectRejected({
      fromGroupId: 2,
      toGroupId: 1,
      amount: 1_000,
      paidAt: "2026-12-10",
    });
    expect(error.message).toMatch(/does not owe/);
  });

  it("rejects a group paying itself", async () => {
    const error = await expectRejected({
      fromGroupId: 1,
      toGroupId: 1,
      amount: 1_000,
      paidAt: "2026-12-10",
    });
    expect(error.message).toMatch(/cannot pay itself/);
  });

  it("rejects an unknown group", async () => {
    const error = await expectRejected({
      fromGroupId: 99,
      toGroupId: 1,
      amount: 1_000,
      paidAt: "2026-12-10",
    });
    expect(error.message).toMatch(/Choose which group/);
  });

  it.each([
    ["zero", 0],
    ["negative", -5],
    ["decimal", 1.5],
    ["NaN", Number.NaN],
    ["over the maximum", MAX_PAYMENT + 1],
  ])("rejects an amount that is %s", async (_label, amount) => {
    await expectRejected({ fromGroupId: 1, toGroupId: 2, amount, paidAt: "2026-12-10" });
  });

  it("rejects an impossible date", async () => {
    const error = await expectRejected({
      fromGroupId: 1,
      toGroupId: 2,
      amount: 1_000,
      paidAt: "2026-02-30",
    });
    expect(error.message).toMatch(/Date is not valid/);
  });
});

describe("voidPayment", () => {
  it("restores the previous debts and removes the payment from the list", async () => {
    const id = await recordPayment(db, {
      fromGroupId: 1,
      toGroupId: 2,
      amount: 20_333,
      paidAt: "2026-12-10",
    });
    expect((await getDebts(db)).some((d) => d.from === 1 && d.to === 2)).toBe(false);
    expect((await listPayments(db)).some((p) => p.id === id)).toBe(true);

    expect(await voidPayment(db, id)).toBe(true);
    expect(await getDebts(db)).toEqual(seededDebts);
    expect((await listPayments(db)).some((p) => p.id === id)).toBe(false);
  });

  it("returns false the second time and changes nothing", async () => {
    const id = await recordPayment(db, {
      fromGroupId: 1,
      toGroupId: 2,
      amount: 10_000,
      paidAt: "2026-12-10",
    });
    expect(await voidPayment(db, id)).toBe(true);
    const afterVoid = await getDebts(db);

    expect(await voidPayment(db, id)).toBe(false);
    expect(await getDebts(db)).toEqual(afterVoid);
  });

  it("returns false for an unknown id", async () => {
    expect(await voidPayment(db, 999_999)).toBe(false);
    expect(await getDebts(db)).toEqual(seededDebts);
  });

  it("allows the same debt to be paid again after voiding", async () => {
    const id = await recordPayment(db, {
      fromGroupId: 1,
      toGroupId: 2,
      amount: 20_333,
      paidAt: "2026-12-10",
    });
    await voidPayment(db, id);

    await recordPayment(db, {
      fromGroupId: 1,
      toGroupId: 2,
      amount: 20_333,
      paidAt: "2026-12-11",
    });
    expect((await getDebts(db)).some((d) => d.from === 1 && d.to === 2)).toBe(false);
  });
});
