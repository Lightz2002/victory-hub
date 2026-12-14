import Link from "next/link";
import { db } from "@/lib/db";
import { formatRupiah } from "@/lib/format";
import { listGroups, listPayments } from "@/lib/queries";
import { voidPaymentAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function PaymentsPage() {
  const [groups, payments] = await Promise.all([listGroups(db), listPayments(db)]);
  const nameOf = (id: number) => groups.find((g) => g.id === id)?.name ?? `#${id}`;

  return (
    <>
      <h1>Payments</h1>
      <p><Link href="/payments/new">+ Record payment</Link></p>

      {payments.length === 0 ? (
        <p className="muted">No payments yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>From</th>
              <th>To</th>
              <th className="num">Amount</th>
              <th>Note</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id}>
                <td>{p.paidAt}</td>
                <td>{nameOf(p.fromGroupId)}</td>
                <td>{nameOf(p.toGroupId)}</td>
                <td className="num">{formatRupiah(p.amount)}</td>
                <td>{p.note}</td>
                <td>
                  <form action={voidPaymentAction} className="inline-form">
                    <input type="hidden" name="id" value={p.id} />
                    <button type="submit" className="small">Void</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
