"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { parseWholeNumber } from "@/lib/parse";
import { PaymentError, recordPayment, voidPayment } from "@/lib/record-payment";

// redirect() throws, so it is always called outside the try/catch below.
function fail(formData: FormData, message: string, amountRaw: string): never {
  const params = new URLSearchParams({
    error: message,
    from: String(formData.get("fromGroupId") ?? ""),
    to: String(formData.get("toGroupId") ?? ""),
    amount: amountRaw,
  });
  redirect(`/payments/new?${params.toString()}`);
}

export async function recordPaymentAction(formData: FormData) {
  const fromGroupId = Number(formData.get("fromGroupId"));
  const toGroupId = Number(formData.get("toGroupId"));
  const amountRaw = String(formData.get("amount") ?? "");
  const paidAt = String(formData.get("paidAt") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 500) || null;

  const amount = parseWholeNumber(amountRaw);
  if (amount === null) fail(formData, "Amount must be a whole number of rupiah.", amountRaw);

  let errorMessage: string | null = null;
  try {
    await recordPayment(db, { fromGroupId, toGroupId, amount, paidAt, note });
  } catch (err) {
    if (err instanceof PaymentError) errorMessage = err.message;
    else throw err; // never swallow unexpected failures
  }

  if (errorMessage !== null) fail(formData, errorMessage, amountRaw);

  revalidatePath("/");
  revalidatePath("/payments");
  redirect("/");
}

export async function voidPaymentAction(formData: FormData) {
  const id = Number(formData.get("id"));
  if (Number.isInteger(id)) await voidPayment(db, id);

  revalidatePath("/");
  revalidatePath("/payments");
  redirect("/payments");
}
