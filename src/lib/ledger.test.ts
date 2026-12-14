import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import { createBill } from "./create-bill";
import { getDebts, listBills, listGroups, listPayments } from "./queries";
import { billLines, bills, payments } from "./schema";
import * as schema from "./schema";
import { seedSampleData } from "./seed-data";

// These tests run the real migration and real SQL against an in-memory Postgres (PGlite),
// so no Docker or running database is needed.
const client = new PGlite();
const db = drizzle(client, { schema });

beforeAll(async () => {
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  await seedSampleData(db);
});

describe("seeded ledger (hand-calculated)", () => {
  // Group ids: A=1, B=2, C=3
  //
  // bill 1, A paid 197.000 -> shares A 65.667, B 65.667, C 65.666
  // bill 2, B paid 138.000 -> shares 46.000 each
  // bill 3, C paid 214.000 -> shares A 71.334, B 71.333, C 71.333
  // payment: B -> A 40.000
  //
  // A vs B: B owes A 65.667 - 40.000 = 25.667, A owes B 46.000  => A owes B 20.333
  // A vs C: C owes A 65.666,            A owes C 71.334         => A owes C 5.668
  // B vs C: C owes B 46.000,            B owes C 71.333         => B owes C 25.333
  it("computes the expected debts", async () => {
    expect(await getDebts(db)).toEqual([
      { from: 1, to: 2, amount: 20_333 },
      { from: 1, to: 3, amount: 5_668 },
      { from: 2, to: 3, amount: 25_333 },
    ]);
  });

  it("net positions across all groups add up to zero", async () => {
    const debts = await getDebts(db);
    const net = new Map<number, number>();
    for (const d of debts) {
      net.set(d.from, (net.get(d.from) ?? 0) - d.amount);
      net.set(d.to, (net.get(d.to) ?? 0) + d.amount);
    }
    const sum = [...net.values()].reduce((a, b) => a + b, 0);
    expect(sum).toBe(0);
  });

  it("sums bill totals in SQL the same way the list view does", async () => {
    const list = await listBills(db);
    expect(list.map((b) => b.total)).toEqual([214_000, 138_000, 197_000]); // newest first
    expect(list.map((b) => b.paidByName)).toEqual(["Keluarga C", "Keluarga B", "Keluarga A"]);
  });

  it("lists groups and payments", async () => {
    expect((await listGroups(db)).map((g) => g.name)).toEqual(["Keluarga A", "Keluarga B", "Keluarga C"]);
    expect(await listPayments(db)).toHaveLength(1);
  });
});

describe("changing the ledger", () => {
  it("a new bill changes balances, and voiding it restores them", async () => {
    const before = await getDebts(db);

    const id = await createBill(db, {
      billDate: "2026-12-10",
      paidByGroupId: 1,
      lines: [{ name: "Martabak", quantity: 1, unitPrice: 90_000 }],
    });
    const during = await getDebts(db);
    expect(during).not.toEqual(before);

    await db.update(bills).set({ voidedAt: new Date() }).where(eq(bills.id, id));
    expect(await getDebts(db)).toEqual(before);
  });

  it("rolls back the whole bill if a line is invalid", async () => {
    const countBefore = (await db.select().from(bills)).length;

    await expect(
      createBill(db, {
        billDate: "2026-12-10",
        paidByGroupId: 1,
        lines: [
          { name: "Good line", quantity: 1, unitPrice: 10_000 },
          { name: "Bad line", quantity: 0, unitPrice: 10_000 }, // violates quantity > 0
        ],
      }),
    ).rejects.toThrow();

    expect((await db.select().from(bills)).length).toBe(countBefore);
  });
});

describe("database constraints", () => {
  it("rejects a payment from a group to itself", async () => {
    await expect(
      db.insert(payments).values({ fromGroupId: 1, toGroupId: 1, amount: 1_000, paidAt: "2026-12-10" }),
    ).rejects.toThrow();
  });

  it("rejects a zero or negative payment", async () => {
    await expect(
      db.insert(payments).values({ fromGroupId: 1, toGroupId: 2, amount: 0, paidAt: "2026-12-10" }),
    ).rejects.toThrow();
  });

  it("rejects a bill line with a negative price", async () => {
    await expect(
      db.insert(billLines).values({ billId: 1, name: "x", quantity: 1, unitPrice: -5 }),
    ).rejects.toThrow();
  });
});
