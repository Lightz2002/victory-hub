import { and, eq, isNull } from "drizzle-orm";
import { formatRupiah } from "./format";
import { isValidDate } from "./parse";
import { getDebts, listGroups, type AnyDb } from "./queries";
import { payments } from "./schema";

export const MAX_PAYMENT = 1_000_000_000;

// A problem the person can fix, shown back on the form.
export class PaymentError extends Error {}

export type NewPaymentInput = {
  fromGroupId: number;
  toGroupId: number;
  amount: number;
  paidAt: string;
  note?: string | null;
  createdBy?: string | null;
};

// Records money already transferred. Balances are never stored: getDebts derives
// them from bills and non-voided payments on every read.
export async function recordPayment(
  db: AnyDb,
  input: NewPaymentInput,
): Promise<number> {
  const groups = await listGroups(db);
  const from = groups.find((g) => g.id === input.fromGroupId);
  const to = groups.find((g) => g.id === input.toGroupId);
  if (!from || !to) {
    throw new PaymentError("Choose which group paid and which group received.");
  }

  if (from.id === to.id) {
    throw new PaymentError("A group cannot pay itself.");
  }

  if (
    !Number.isInteger(input.amount) ||
    input.amount < 1 ||
    input.amount > MAX_PAYMENT
  ) {
    throw new PaymentError(
      `Amount must be a whole number of rupiah from 1 to ${formatRupiah(MAX_PAYMENT)}.`,
    );
  }

  if (!isValidDate(input.paidAt)) {
    throw new PaymentError("Date is not valid.");
  }

  // Only settle an existing debt, and never more than it. This catches the most
  // common mistake (an extra zero) and payments entered the wrong way round.
  const debts = await getDebts(db);
  const debt = debts.find((d) => d.from === from.id && d.to === to.id);
  if (!debt) {
    throw new PaymentError(
      `${from.name} does not owe ${to.name} anything right now.`,
    );
  }
  if (input.amount > debt.amount) {
    throw new PaymentError(
      `${from.name} only owes ${to.name} ${formatRupiah(debt.amount)}, so ${formatRupiah(input.amount)} is too much.`,
    );
  }

  // Known limitation: the debt check above and this insert are separate steps, so
  // two payments submitted at the same instant could both pass. Fixing it needs a
  // lock or a transaction that re-reads the ledger.
  // TODO: once Better Auth is added, take the paying group from the session and
  // store the user id in createdBy.
  const [payment] = await db
    .insert(payments)
    .values({
      fromGroupId: from.id,
      toGroupId: to.id,
      amount: input.amount,
      paidAt: input.paidAt,
      note: input.note ?? null,
      createdBy: input.createdBy ?? null,
    })
    .returning({ id: payments.id });

  return payment.id;
}

// Payments are never deleted. Returns false when the id does not exist or was
// already voided.
export async function voidPayment(db: AnyDb, id: number): Promise<boolean> {
  const changed = await db
    .update(payments)
    .set({ voidedAt: new Date() })
    .where(and(eq(payments.id, id), isNull(payments.voidedAt)))
    .returning({ id: payments.id });

  return changed.length > 0;
}
