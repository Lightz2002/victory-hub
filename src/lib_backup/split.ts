export type Bill = { paidByGroupId: number; total: number; voided: boolean };
export type Payment = {
  fromGroupId: number;
  toGroupId: number;
  amount: number;
  voided: boolean;
};
export type Debt = { from: number; to: number; amount: number };

// Split an integer total across groups. Leftover rupiah go to the lowest ids first.
export function splitEqually(
  total: number,
  groupIds: number[],
): Record<number, number> {
  const ids = [...groupIds].sort((a, b) => a - b);
  const base = Math.floor(total / ids.length);
  const remainder = total % ids.length;

  const shares: Record<number, number> = {};
  ids.forEach((id, i) => {
    shares[id] = base + (i < remainder ? 1 : 0);
  });
  return shares;
}

// Net debt between every pair of groups, after bills and payments.
export function pairBalances(
  bills: Bill[],
  payments: Payment[],
  groupIds: number[],
): Debt[] {
  const owed: Record<string, number> = {}; // "from>to" -> amount from owes to
  const add = (from: number, to: number, amount: number) => {
    const key = `${from}>${to}`;
    owed[key] = (owed[key] ?? 0) + amount > 0 ? (owed[key] ?? 0) + amount : 0;
  };

  for (const bill of bills) {
    if (bill.voided) continue;
    const shares = splitEqually(bill.total, groupIds);
    for (const id of groupIds) {
      if (id !== bill.paidByGroupId) add(id, bill.paidByGroupId, shares[id]);
    }
  }

  for (const p of payments) {
    if (p.voided) continue;
    add(p.fromGroupId, p.toGroupId, -p.amount);
  }

  const result: Debt[] = [];
  const ids = [...groupIds].sort((a, b) => a - b);
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i],
        b = ids[j];
      const net = (owed[`${a}>${b}`] ?? 0) - (owed[`${b}>${a}`] ?? 0);
      if (net > 0) result.push({ from: a, to: b, amount: net });
      else if (net < 0) result.push({ from: b, to: a, amount: -net });
    }
  }
  return result;
}

// What this group owes to others
export function iOwe(groupId: number, debts: Debt[]): Debt[] {
  return debts.filter((d) => d.from === groupId);
}

// What others owe to this group
export function owedToMe(groupId: number, debts: Debt[]): Debt[] {
  return debts.filter((d) => d.to === groupId);
}

export function sumDebts(debts: Debt[]): number {
  return debts.reduce((sum, d) => sum + d.amount, 0);
}
