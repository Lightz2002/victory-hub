import { createBill } from "./create-bill";
import type { AnyDb } from "./queries";
import { groups, payments } from "./schema";

// Sample data in rupiah. Totals are chosen so the rounding rule shows up:
//   bill 1: Rp 197.000 / 3 = 65.666,67 -> remainder 2
//   bill 2: Rp 138.000 / 3 = 46.000    -> divides evenly
//   bill 3: Rp 214.000 / 3 = 71.333,33 -> remainder 1
export async function seedSampleData(db: AnyDb): Promise<void> {
  const inserted = await db
    .insert(groups)
    .values([{ name: "Keluarga A" }, { name: "Keluarga B" }, { name: "Keluarga C" }])
    .returning({ id: groups.id, name: groups.name });

  const idOf = (name: string) => inserted.find((g) => g.name === name)!.id;
  const A = idOf("Keluarga A");
  const B = idOf("Keluarga B");
  const C = idOf("Keluarga C");

  // A paid: 96.000 + 60.000 + 36.000 + 5.000 = 197.000
  await createBill(db, {
    billDate: "2026-12-05",
    paidByGroupId: A,
    note: "Makan malam Warung Padang",
    lines: [
      { name: "Nasi Rendang", quantity: 3, unitPrice: 32_000 },
      { name: "Ayam Pop", quantity: 2, unitPrice: 30_000 },
      { name: "Es Teh", quantity: 6, unitPrice: 6_000 },
      { name: "Kerupuk", quantity: 1, unitPrice: 5_000 },
    ],
  });

  // B paid: 88.000 + 50.000 = 138.000
  await createBill(db, {
    billDate: "2026-12-07",
    paidByGroupId: B,
    note: "Kopi dan snack",
    lines: [
      { name: "Kopi Susu", quantity: 4, unitPrice: 22_000 },
      { name: "Roti Bakar", quantity: 2, unitPrice: 25_000 },
    ],
  });

  // C paid: 140.000 + 32.000 + 42.000 = 214.000
  await createBill(db, {
    billDate: "2026-12-09",
    paidByGroupId: C,
    note: "Sate Ayam",
    lines: [
      { name: "Sate Ayam", quantity: 4, unitPrice: 35_000 },
      { name: "Lontong", quantity: 8, unitPrice: 4_000 },
      { name: "Teh Botol", quantity: 6, unitPrice: 7_000 },
    ],
  });

  // B pays A back part of what B owed.
  await db.insert(payments).values({
    fromGroupId: B,
    toGroupId: A,
    amount: 40_000,
    paidAt: "2026-12-08",
    note: "Cicil dulu",
  });
}
