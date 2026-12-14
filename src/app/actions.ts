"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { LINE_ROWS } from "@/lib/bill-form";
import { createBill } from "@/lib/create-bill";
import { db } from "@/lib/db";
import { listGroups } from "@/lib/queries";

const MAX_QUANTITY = 10_000;
const MAX_UNIT_PRICE = 100_000_000; // Rp 100 million per unit keeps us far from the int4 limit

function fail(message: string): never {
  redirect(`/bills/new?error=${encodeURIComponent(message)}`);
}

function parseWholeNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isInteger(n) ? n : null;
}

// Saves facts only (who paid, what, how many, what price). The split is calculated on read.
// TODO: once Better Auth is added, take the group from the logged-in user's session
// instead of trusting the form, and store the user id in createdBy.
export async function createBillAction(formData: FormData) {
  const billDate = String(formData.get("billDate") ?? "");
  const validDate =
    /^\d{4}-\d{2}-\d{2}$/.test(billDate) &&
    new Date(`${billDate}T00:00:00Z`).toISOString().slice(0, 10) === billDate;
  if (!validDate) fail("Date is not valid.");

  const groups = await listGroups(db);
  const paidByGroupId = Number(formData.get("paidByGroupId"));
  if (!groups.some((g) => g.id === paidByGroupId)) fail("Choose which group paid.");

  const note = String(formData.get("note") ?? "").trim().slice(0, 500) || null;

  const lines: { name: string; quantity: number; unitPrice: number }[] = [];
  for (let i = 0; i < LINE_ROWS; i++) {
    const name = String(formData.get(`name-${i}`) ?? "").trim();
    const qtyRaw = String(formData.get(`qty-${i}`) ?? "");
    const priceRaw = String(formData.get(`price-${i}`) ?? "");

    if (name === "" && qtyRaw.trim() === "" && priceRaw.trim() === "") continue; // empty row

    const row = i + 1;
    if (name === "") fail(`Row ${row}: item name is missing.`);
    if (name.length > 255) fail(`Row ${row}: item name is too long.`);

    const quantity = parseWholeNumber(qtyRaw);
    if (quantity === null || quantity < 1 || quantity > MAX_QUANTITY) {
      fail(`Row ${row}: quantity must be a whole number from 1 to ${MAX_QUANTITY}.`);
    }

    const unitPrice = parseWholeNumber(priceRaw);
    if (unitPrice === null || unitPrice < 0 || unitPrice > MAX_UNIT_PRICE) {
      fail(`Row ${row}: price must be a whole number of rupiah.`);
    }

    lines.push({ name, quantity, unitPrice });
  }

  if (lines.length === 0) fail("Add at least one item.");

  await createBill(db, { billDate, paidByGroupId, note, lines });

  revalidatePath("/");
  revalidatePath("/bills");
  redirect("/bills");
}
