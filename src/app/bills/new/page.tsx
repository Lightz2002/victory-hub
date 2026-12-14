import { db } from "@/lib/db";
import { LINE_ROWS } from "@/lib/bill-form";
import { todayJakarta } from "@/lib/format";
import { listGroups } from "@/lib/queries";
import { createBillAction } from "../../actions";

export const dynamic = "force-dynamic";

export default async function NewBillPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const groups = await listGroups(db);

  return (
    <>
      <h1>New bill</h1>

      {error && <div className="error" role="alert">{error}</div>}

      {groups.length === 0 ? (
        <p className="muted">Create groups first. Run <code>npm run db:seed</code> for sample groups.</p>
      ) : (
        <form action={createBillAction} className="bill-form">
          <label>
            Date
            <input type="date" name="billDate" defaultValue={todayJakarta()} required />
          </label>

          <label>
            Paid by
            <select name="paidByGroupId" required defaultValue="">
              <option value="" disabled>Choose a group</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </label>

          <label>
            Note (optional)
            <input type="text" name="note" maxLength={500} placeholder="e.g. Makan malam" />
          </label>

          <fieldset>
            <legend>Items (price in rupiah, per unit)</legend>
            <div style={{ display: "grid", gap: "0.5rem" }}>
              {Array.from({ length: LINE_ROWS }, (_, i) => (
                <div key={i} className="line-row">
                  <input type="text" name={`name-${i}`} placeholder="Item" maxLength={255} aria-label={`Item ${i + 1} name`} />
                  <input type="number" name={`qty-${i}`} placeholder="Qty" min={1} step={1} aria-label={`Item ${i + 1} quantity`} />
                  <input type="number" name={`price-${i}`} placeholder="Price" min={0} step={1} aria-label={`Item ${i + 1} price`} />
                </div>
              ))}
            </div>
            <p className="muted">Leave unused rows empty. The split between groups is calculated automatically.</p>
          </fieldset>

          <button type="submit" className="primary">Save bill</button>
        </form>
      )}
    </>
  );
}
