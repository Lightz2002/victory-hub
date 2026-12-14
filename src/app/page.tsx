import Link from "next/link";
import { db } from "@/lib/db";
import { formatRupiah } from "@/lib/format";
import { getDebts, listBills, listGroups, listPayments } from "@/lib/queries";
import { iOwe, owedToMe, sumDebts } from "@/lib/split";

// Reads the database on every request. Never prerender a ledger at build time.
export const dynamic = "force-dynamic";

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ group?: string }>;
}) {
  const { group } = await searchParams;

  const [groups, debts, bills, payments] = await Promise.all([
    listGroups(db),
    getDebts(db),
    listBills(db),
    listPayments(db),
  ]);

  const nameOf = (id: number) => groups.find((g) => g.id === id)?.name ?? `#${id}`;
  const selected = groups.find((g) => String(g.id) === group);

  if (groups.length === 0) {
    return (
      <>
        <h1>Dashboard</h1>
        <p className="muted">No groups yet. Run <code>npm run db:seed</code> to load sample data.</p>
      </>
    );
  }

  return (
    <>
      <h1>Dashboard</h1>

      <div className="tabs">
        <Link href="/" aria-current={selected ? undefined : "page"}>All groups</Link>
        {groups.map((g) => (
          <Link key={g.id} href={`/?group=${g.id}`} aria-current={selected?.id === g.id ? "page" : undefined}>
            {g.name}
          </Link>
        ))}
      </div>

      {selected && <GroupSummary groupId={selected.id} name={selected.name} debts={debts} bills={bills} nameOf={nameOf} />}

      <h2>Who owes whom</h2>
      {debts.length === 0 ? (
        <p className="muted">Everyone is settled.</p>
      ) : (
        <table>
          <thead>
            <tr><th>From</th><th>To</th><th className="num">Amount</th><th /></tr>
          </thead>
          <tbody>
            {debts.map((d) => (
              <tr key={`${d.from}-${d.to}`}>
                <td>{nameOf(d.from)}</td>
                <td>{nameOf(d.to)}</td>
                <td className="num">{formatRupiah(d.amount)}</td>
                <td><Link href={`/payments/new?from=${d.from}&to=${d.to}`}>Record payment</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Payments recorded</h2>
      {payments.length === 0 ? (
        <p className="muted">No payments yet.</p>
      ) : (
        <table>
          <thead>
            <tr><th>Date</th><th>From</th><th>To</th><th className="num">Amount</th></tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id}>
                <td>{p.paidAt}</td>
                <td>{nameOf(p.fromGroupId)}</td>
                <td>{nameOf(p.toGroupId)}</td>
                <td className="num">{formatRupiah(p.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function GroupSummary({
  groupId,
  name,
  debts,
  bills,
  nameOf,
}: {
  groupId: number;
  name: string;
  debts: Awaited<ReturnType<typeof getDebts>>;
  bills: Awaited<ReturnType<typeof listBills>>;
  nameOf: (id: number) => string;
}) {
  const owing = iOwe(groupId, debts);
  const owed = owedToMe(groupId, debts);
  const paidBills = bills.filter((b) => b.paidByGroupId === groupId);

  return (
    <section>
      <div className="cards">
        <div className="card">
          <div className="label">{name} owes</div>
          <div className="value bad">{formatRupiah(sumDebts(owing))}</div>
        </div>
        <div className="card">
          <div className="label">Owed to {name}</div>
          <div className="value good">{formatRupiah(sumDebts(owed))}</div>
        </div>
        <div className="card">
          <div className="label">Bills paid by {name}</div>
          <div className="value">{paidBills.length}</div>
          <div className="muted">{formatRupiah(paidBills.reduce((s, b) => s + b.total, 0))}</div>
        </div>
      </div>

      {owing.length > 0 && (
        <ul>
          {owing.map((d) => (
            <li key={`o-${d.to}`}>Owes {nameOf(d.to)} <strong>{formatRupiah(d.amount)}</strong></li>
          ))}
        </ul>
      )}
      {owed.length > 0 && (
        <ul>
          {owed.map((d) => (
            <li key={`i-${d.from}`}>{nameOf(d.from)} owes this group <strong>{formatRupiah(d.amount)}</strong></li>
          ))}
        </ul>
      )}
    </section>
  );
}
