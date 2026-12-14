import { billLines, bills } from "./schema";
import type { AnyDb } from "./queries";

export type NewBillInput = {
  billDate: string; // YYYY-MM-DD
  paidByGroupId: number;
  note?: string | null;
  createdBy?: string | null;
  lines: { name: string; quantity: number; unitPrice: number }[];
};

// Saves facts only: who paid, what was bought, at what price.
// No splitting here. The split is calculated when balances are read.
export async function createBill(db: AnyDb, input: NewBillInput): Promise<number> {
  return db.transaction(async (tx) => {
    const [bill] = await tx
      .insert(bills)
      .values({
        billDate: input.billDate,
        paidByGroupId: input.paidByGroupId,
        note: input.note ?? null,
        createdBy: input.createdBy ?? null,
      })
      .returning({ id: bills.id });

    await tx.insert(billLines).values(
      input.lines.map((l) => ({
        billId: bill.id,
        name: l.name,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
      })),
    );

    return bill.id;
  });
}
