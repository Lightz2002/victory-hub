import Link from "next/link";
import { db } from "@/lib/db";
import { formatRupiah } from "@/lib/format";
import { listBills, listGroups } from "@/lib/queries";
import { splitEqually } from "@/lib/split";

export const dynamic = "force-dynamic";

export default async function BillsPage() {
  const [groups, bills] = await Promise.all([listGroups(db), listBills(db)]);
  const groupIds = groups.map((g) => g.id);

  return (
    <>
      <h1>Bills</h1>
      <p><Link href="/bills/new">+ New bill</Link></p>

      {bills.length === 0 && <p className="muted">No bills yet.</p>}

      {bills.map((bill) => {
        // splitEqually is called here, on read. Shares are never stored.
        const shares = splitEqually(bill.total, groupIds);
        return (
          <article key={bill.id} className="bill">
            <header>
              <div>
                <strong>{bill.note || "Bill"}</strong>
                <div className="muted">{bill.billDate} · paid by {bill.paidByName}</div>
              </div>
              <div className="num"><strong>{formatRupiah(bill.total)}</strong></div>
            </header>

            <table>
              <thead>
                <tr><th>Item</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Subtotal</th></tr>
              </thead>
              <tbody>
                {bill.lines.map((l) => (
                  <tr key={l.id}>
                    <td>{l.name}</td>
                    <td className="num">{l.quantity}</td>
                    <td className="num">{formatRupiah(l.unitPrice)}</td>
                    <td className="num">{formatRupiah(l.quantity * l.unitPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="shares">
              Split equally:{" "}
              {groups.map((g, i) => (
                <span key={g.id}>
                  {i > 0 && " · "}
                  {g.name} {formatRupiah(shares[g.id])}
                </span>
              ))}
            </div>
          </article>
        );
      })}
    </>
  );
}
