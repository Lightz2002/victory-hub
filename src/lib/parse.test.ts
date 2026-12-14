import { describe, expect, it } from "vitest";
import { isValidDate, parseWholeNumber } from "./parse";

describe("parseWholeNumber", () => {
  it("accepts whole numbers, including surrounding spaces", () => {
    expect(parseWholeNumber("42000")).toBe(42_000);
    expect(parseWholeNumber(" 42000 ")).toBe(42_000);
    expect(parseWholeNumber("0")).toBe(0);
    expect(parseWholeNumber("-5")).toBe(-5);
  });

  it("returns null for empty input, decimals and text", () => {
    expect(parseWholeNumber("")).toBeNull();
    expect(parseWholeNumber("   ")).toBeNull();
    expect(parseWholeNumber("12.5")).toBeNull();
    expect(parseWholeNumber("abc")).toBeNull();
  });
});

describe("isValidDate", () => {
  it("accepts real calendar dates", () => {
    expect(isValidDate("2026-12-11")).toBe(true);
    expect(isValidDate("2028-02-29")).toBe(true); // leap day
  });

  it("rejects impossible dates and other formats", () => {
    expect(isValidDate("2026-02-30")).toBe(false);
    expect(isValidDate("2027-02-29")).toBe(false);
    expect(isValidDate("2026-13-01")).toBe(false);
    expect(isValidDate("12/11/2026")).toBe(false);
    expect(isValidDate("")).toBe(false);
  });

  it("never throws on impossible dates", () => {
    expect(() => isValidDate("2026-13-01")).not.toThrow();
    expect(() => isValidDate("2026-02-30")).not.toThrow();
  });
});
