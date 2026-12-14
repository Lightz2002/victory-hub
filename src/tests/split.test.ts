import { describe, it, expect } from "vitest";
import { splitEqually, pairBalances } from "../lib_backup/split";

describe("splitEqually", () => {
  it("gives the leftover rupiah to the lowest group ids", () => {
    expect(splitEqually(100_000, [1, 2, 3])).toEqual({
      1: 33_334,
      2: 33_333,
      3: 33_333,
    });
  });

  it("always sums to the total", () => {
    for (const total of [1, 2, 99_999, 100_000, 123_457]) {
      const shares = Object.values(splitEqually(total, [3, 1, 2]));
      expect(shares.reduce((a, b) => a + b, 0)).toBe(total);
    }
  });
});

describe("pairBalances", () => {
  const bill = { paidByGroupId: 1, total: 100_000, voided: false };

  it("shows who owes the payer", () => {
    const result = pairBalances([bill], [], [1, 2, 3]);
    expect(result).toEqual([
      { from: 2, to: 1, amount: 33_333 },
      { from: 3, to: 1, amount: 33_333 },
    ]);
  });

  it("reduces the debt after a payment", () => {
    const payment = {
      fromGroupId: 2,
      toGroupId: 1,
      amount: 33_333,
      voided: false,
    };
    const result = pairBalances([bill], [payment], [1, 2, 3]);
    expect(result).toEqual([{ from: 3, to: 1, amount: 33_333 }]);
  });

  it("ignores voided bills", () => {
    expect(pairBalances([{ ...bill, voided: true }], [], [1, 2, 3])).toEqual(
      [],
    );
  });

  it("count as paid off after overpayment", () => {
    const payment = {
      fromGroupId: 3,
      toGroupId: 1,
      amount: 34_000,
      voided: false,
    };

    const result = pairBalances([bill], [payment], [1, 2, 3]);
    expect(result).toEqual([{ from: 2, to: 1, amount: 33_333 }]);
  });

  it("count as not paid off after underpayment", () => {
    const payment = {
      fromGroupId: 3,
      toGroupId: 1,
      amount: 29_333,
      voided: false,
    };

    const result = pairBalances([bill], [payment], [1, 2, 3]);
    expect(result).toEqual([
      { from: 2, to: 1, amount: 33_333 },
      { from: 3, to: 1, amount: 4_000 },
    ]);
  });
});
