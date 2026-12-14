import Link from "next/link";
import { db } from "@/lib/db";
import { formatRupiah, todayJakarta } from "@/lib/format";
import { getDebts, listGroups } from "@/lib/queries";
import { recordPaymentAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function NewPaymentPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; from?: string; to?: string; amount?: string }>;
}) {
  const { error, from, to, amount } = await searchParams;
  const [groups, debts] = await Promise.all([listGroups(db), getDebts(db)]);
  const nameOf = (id: number) => groups.find((g) => g.id === id)?.name ?? `#${id}`;

  const fromId = Number(from);
  const toId = Number(to);
  const matchedDebt = debts.find((d) => d.from === fromId && d.to === toId);

  // Coming from a debt link: prefill the full amount unless one was typed already.
  const hasAmount = amount !== undefined && amount !== "";
  const defaultAmount = hasAmount ? amount : matchedDebt ? String(matchedDebt.amount) : "";

  // Keep the chosen groups when an error sends us back.
  const fromValue = groups.some((g) => String(g.id) === from) ? from : "";
  const toValue = groups.some((g) => String(g.id) === to) ? to : "";

  return (
    <>
      <h1>Record payment</h1>

      {error && <div className="error" role="alert">{error}</div>}

      {debts.length === 0 ? (
        <p className="muted">Nobody owes anything right now, so there is nothing to pay.</p>
      ) : (
        <>
          <form action={recordPaymentAction} className="bill-form">
            <label>
              Paid by
              <select name="fromGroupId" required defaultValue={fromValue}>
                <option value="" disabled>Choose a group</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </label>

            <label>
              Paid to
              <select name="toGroupId" required defaultValue={toValue}>
                <option value="" disabled>Choose a group</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </label>

            <label>
              Amount (rupiah)
              <input type="number" name="amount" min={1} step={1} required defaultValue={defaultAmount} />
            </label>

            <label>
              Date
              <input type="date" name="paidAt" defaultValue={todayJakarta()} required />
            </label>

            <label>
              Note (optional)
              <input type="text" name="note" maxLength={500} placeholder="e.g. Cicil dulu" />
            </label>

            <button type="submit" className="primary">Save payment</button>
          </form>

          <h2>Open debts</h2>
          <ul>
            {debts.map((d) => (
              <li key={`${d.from}-${d.to}`}>
                <Link href={`/payments/new?from=${d.from}&to=${d.to}`}>
                  {nameOf(d.from)} owes {nameOf(d.to)} {formatRupiah(d.amount)}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
