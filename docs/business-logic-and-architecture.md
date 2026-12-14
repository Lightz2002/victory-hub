# Bill Split — Business Logic & Architecture

Source of truth: commit `59a91f0c0981797fbad52fcc9b4b2551201db14f`
("minimum business logic and ui to test first", 2026-12-14).

This document describes what the app does (domain rules) and how the code is
organized (architecture) as of that commit.

---

## 1. What the app is

A shared-expense ledger for a small, fixed set of **groups** (e.g. families).
Groups take turns paying for shared meals. The app records **bills** (who paid,
what was bought), records **payments** (money already sent between groups), and
derives **who owes whom** from those two facts.

The guiding principle of the whole design:

> **Store facts, derive balances.**
> Bills, bill lines and payments are the only stored state. Totals, splits and
> debts are never stored — they are recomputed on every read.

That makes the ledger always consistent: there is no cached balance to drift,
and correcting history is a matter of adding records or voiding them.

---

## 2. Domain model

Four tables (`src/lib/schema.ts`, migration `drizzle/0000_swift_psynapse.sql`).

### `groups`
A payer/settle-up unit (family, household, person).

| column | type | notes |
| --- | --- | --- |
| `id` | `serial` PK | |
| `name` | `varchar(20)` not null, unique | short label shown in UI |
| `created_at` | `timestamptz` not null, default `now()` | |

### `bills`
One shared purchase ("the meal") and who fronted the money.

| column | type | notes |
| --- | --- | --- |
| `id` | `serial` PK | |
| `bill_date` | `date` (`YYYY-MM-DD` string in TS) | when the meal happened |
| `paid_by_group_id` | `integer` not null → `groups.id` | who advanced the money |
| `note` | `text` | free text, max 500 chars enforced in the action |
| `created_by` | `text` | reserved for Better Auth user id; currently unauth'd |
| `created_at`, `updated_at` | `timestamptz` not null | `updated_at` not yet maintained by code |
| `voided_at` | `timestamptz` nullable | soft delete; bills are **never hard-deleted** |

Indexes: `bills_paid_by_idx`, `bills_date_idx`.

### `bill_lines`
The itemized content of a bill. One row per item.

| column | type | notes |
| --- | --- | --- |
| `id` | `serial` PK | |
| `bill_id` | `integer` not null → `bills.id` **on delete cascade** | |
| `name` | `varchar(255)` not null | **snapshot** of the item name |
| `quantity` | `integer` not null | must be `> 0` (DB check) |
| `unit_price` | `integer` not null | rupiah, must be `>= 0` (DB check) |

Index: `bill_lines_bill_idx`.

`name` and `unit_price` are intentional snapshots: future catalog/item changes
must never retroactively alter historical bills.

### `payments`
Money already transferred between two groups, used to settle debts.

| column | type | notes |
| --- | --- | --- |
| `id` | `serial` PK | |
| `from_group_id` | `integer` not null → `groups.id` | payer |
| `to_group_id` | `integer` not null → `groups.id` | payee |
| `amount` | `integer` not null | rupiah, must be `> 0` |
| `paid_at` | `date` (`YYYY-MM-DD` string) | |
| `note`, `created_by`, `created_at` | | same conventions as bills |
| `voided_at` | `timestamptz` nullable | soft delete |

Indexes: `payments_from_idx`, `payments_to_idx`.
Checks: amount `> 0`, and `from_group_id <> to_group_id` (no self-payment).

### Money & dates

- **Money is `integer` rupiah everywhere.** No floats, no decimals, in DB, in
  domain types, and in arithmetic. Formatting to `Rp 197.000` happens only at
  the edge (`src/lib/format.ts`).
- **Dates are plain calendar dates**, stored as Postgres `date` and read as
  `"YYYY-MM-DD"` strings via Drizzle `{ mode: "string" }` to avoid timezone
  shifts.
- **Timezone is `Asia/Jakarta`.** `todayJakarta()` computes "today" explicitly in
  Jakarta, not in the server's local timezone (`en-CA` locale yields
  `YYYY-MM-DD`).

---

## 3. Business rules

### 3.1 Bill totals

A bill's total is `SUM(quantity × unit_price)` over its lines.

- In SQL (`loadLedgerInputs`) the multiplication is cast to `bigint` before
  summing, then cast back, so a large bill cannot overflow 32-bit arithmetic
  inside Postgres.
- In the list view (`listBills`) the same total is computed in JS from the
  already-loaded lines.
- A bill with no lines has total `0` (SQL uses `coalesce(..., 0)`).

### 3.2 Equal split with deterministic rounding

Every bill is currently split **equally among all groups in the system**, not
per participant. `splitEqually(total, groupIds)` in `src/lib/split.ts`:

1. Sort group ids ascending.
2. `base = floor(total / n)`, `remainder = total % n`.
3. The first `remainder` groups (lowest ids) pay `base + 1`; the rest pay `base`.

Properties:

- Shares always sum exactly to the total — no rupiah is created or lost.
- Rounding is deterministic and reproducible, because "who pays the extra
  rupiah" depends only on immutable group ids.
- The payer's own share is a self-debt of zero and is skipped when building
  debts (`id !== bill.paidByGroupId`).

Example: `197_000 / 3` → `65_667 / 65_667 / 65_666` for ids `1 / 2 / 3`.

### 3.3 Who owes whom (pairwise netting)

`pairBalances(bills, payments, groupIds)` produces at most one row per pair of
groups — the **net** position, not a transaction history.

Algorithm:

1. Keep a map `"from>to" -> amount that from owes to`.
2. For each non-voided bill, split its total equally and add
   `share[groupId]` to `owed[groupId -> paidByGroupId]` for every group other
   than the payer.
3. For each non-voided payment, add `-amount` to
   `owed[fromGroupId -> toGroupId]` (a payment reduces that directional debt).
4. For every unordered pair `(a, b)` with `a < b`, compute
   `net = owed[a>b] - owed[b>a]`:
   - `net > 0` → `{ from: a, to: b, amount: net }`
   - `net < 0` → `{ from: b, to: a, amount: -net }`
   - `net = 0` → no row emitted.
5. Pairs are emitted in ascending id order.

Consequences:

- **Debts are always netted per pair**, so two groups with cross-claims show a
  single direction and amount.
- **Overpayment naturally reverses the direction.** Paying more than owed flips
  the sign, and the pair then reads "B owes A" (or vice versa). This is a
  deliberate change from the old `src/lib_backup/split.ts`, which clamped every
  running balance at `0` and therefore silently swallowed overpayments.
- **Total net position across all groups is zero.** This invariant is asserted
  by a test.
- Because shares are recomputed from *all current groups*, adding a new group
  retroactively changes how every historical bill is split. This is accepted
  behavior for the "first test" milestone, not an accident.

### 3.4 Voiding, not deleting

Bills and payments are never hard-deleted. Setting `voided_at`:

- removes the record from `listBills` / `listPayments`,
- makes `pairBalances` ignore it,
- restores balances to exactly what they were before the record existed
  (covered by a test).

Voided records remain in the database for audit purposes.

### 3.5 Input validation (server-side)

Validation lives in the server action `createBillAction`
(`src/app/actions.ts`), so it is not possible to bypass it through the UI:

- `billDate` must match `YYYY-MM-DD` **and** round-trip through
  `new Date(...).toISOString()` (rejects `2026-02-31`-style dates).
- `paidByGroupId` must be an existing group id.
- `note` is trimmed, capped at 500 chars, and empty becomes `null`.
- Up to `LINE_ROWS = 8` item rows are read. A row with name, qty and price all
  blank is treated as unused and skipped.
- Per row: name required, ≤ 255 chars; quantity a whole number between
  `1` and `10_000`; unit price a whole number between `0` and
  `100_000_000` (Rp 100 M/unit, chosen to stay far from the `int4` limit).
- At least one line is required.
- Any failure redirects back to `/bills/new?error=...` with a human-readable
  message; nothing is written.

The numeric bounds are duplicated as DB `CHECK` constraints where it matters
(`quantity > 0`, `unit_price >= 0`, `amount > 0`,
`from_group_id <> to_group_id`), so integrity does not depend on the action.

### 3.6 Atomic writes

`createBill()` wraps the bill header and all its lines in a single
`db.transaction(...)`. A failing line (e.g. quantity `0`) rolls back the entire
bill — verified by a test that asserts the bill count is unchanged.

---

## 4. Worked example (seed data)

`seedSampleData()` (`src/lib/seed-data.ts`) creates three groups and four
ledger facts. Amounts are chosen so the rounding rule is visible.

| fact | payer | lines total |
| --- | --- | --- |
| bill 1, 2026-12-05 | A | 197.000 |
| bill 2, 2026-12-07 | B | 138.000 |
| bill 3, 2026-12-09 | C | 214.000 |
| payment, 2026-12-08 | B → A | 40.000 |

Equal split of each bill (`197.000/3 = 65.666,67`, `138.000/3 = 46.000`,
`214.000/3 = 71.333,33`):

| bill | A | B | C |
| --- | --- | --- | --- |
| 1 (A paid) | 65.667 | 65.667 | 65.666 |
| 2 (B paid) | 46.000 | 46.000 | 46.000 |
| 3 (C paid) | 71.334 | 71.333 | 71.333 |

Pairwise netting, including the Rp 40.000 payment from B to A:

- **A ↔ B:** B owes A `65.667 − 40.000 = 25.667`; A owes B `46.000` →
  **A owes B 20.333**
- **A ↔ C:** C owes A `65.666`; A owes C `71.334` → **A owes C 5.668**
- **B ↔ C:** C owes B `46.000`; B owes C `71.333` → **B owes C 25.333**

Resulting ledger:

```text
A → B   20.333
A → C    5.668
B → C   25.333
```

These exact numbers are asserted in `src/lib/ledger.test.ts`.

---

## 5. Architecture

### 5.1 Layers

```text
┌──────────────────────────────────────────────────────────────┐
│ UI (Next.js App Router, React Server Components)             │
│  src/app/layout.tsx      nav shell                           │
│  src/app/page.tsx        dashboard: debts, payments, group    │
│  src/app/bills/page.tsx  bill list + per-group shares         │
│  src/app/bills/new/...   bill entry form                      │
└───────────────┬──────────────────────────────┬───────────────┘
                │ reads (async, direct)        │ writes (server action)
                ▼                              ▼
┌──────────────────────────────┐  ┌────────────────────────────┐
│ Read model                   │  │ Command                    │
│ src/lib/queries.ts           │  │ src/app/actions.ts         │
│  listGroups / listBills /    │  │  validation                │
│  listPayments / getDebts     │  │  createBill() transaction  │
└──────────────┬───────────────┘  └─────────────┬──────────────┘
               │                                │
               ▼                                ▼
┌──────────────────────────────┐  ┌────────────────────────────┐
│ Pure domain logic            │  │ Persistence                │
│ src/lib/split.ts             │  │ src/lib/schema.ts (Drizzle)│
│  splitEqually                │  │ src/lib/db.ts (pg Pool)    │
│  pairBalances / iOwe / ...   │  │ drizzle/ migrations        │
└──────────────────────────────┘  └────────────────────────────┘
```

Key point: all arithmetic lives in `src/lib/split.ts` as **pure functions with
no DB imports**. `queries.ts` loads minimal inputs and delegates. The UI never
computes a balance itself; it only slices the debt list (`iOwe`, `owedToMe`) and
formats money.

### 5.2 Files

| path | role |
| --- | --- |
| `src/lib/schema.ts` | table definitions, FKs, indexes, checks |
| `src/lib/db.ts` | Drizzle client over a `pg` `Pool`; pool cached on `globalThis` in non-production so `next dev` hot reloads don't leak connections |
| `src/lib/queries.ts` | read model; `AnyDb` type accepts both node-postgres and PGlite |
| `src/lib/create-bill.ts` | single write path for bills, transactional |
| `src/lib/split.ts` | pure split / netting logic and types |
| `src/lib/format.ts` | `formatRupiah`, `todayJakarta` |
| `src/lib/bill-form.ts` | `LINE_ROWS` constant (kept out of `actions.ts` because a `"use server"` module may only export async functions) |
| `src/app/actions.ts` | `"use server"` form handler: validate → write → revalidate → redirect |
| `src/app/page.tsx` | dashboard, `?group=<id>` tab filter, per-group cards |
| `src/app/bills/page.tsx` | active bills with item tables and computed shares |
| `src/app/bills/new/page.tsx` | new-bill form, error display |
| `src/lib/seed-data.ts` | sample groups/bills/payment |
| `scripts/seed.ts` | CLI seed runner, guards against re-seeding |
| `drizzle.config.ts` | drizzle-kit config, loads `.env.local` then `.env` |
| `drizzle/` | generated migration + journal/snapshot |
| `src/lib_backup/*` | pre-refactor copies of the old scaffold (`db`, `schema`, `split`, `utils`) — not imported by app code; kept only for comparison |

### 5.3 Request flows

**Read path (every page):**

1. RSC renders on the server with `export const dynamic = "force-dynamic"`, so no
   ledger is ever prerendered at build time.
2. Queries run in parallel with `Promise.all` (`listGroups`, `getDebts`,
   `listBills`, `listPayments`).
3. `getDebts` → `loadLedgerInputs` loads bill totals (one grouped SQL query,
   `bigint`-safe) and payments (one query), then calls `pairBalances` with the
   full group id list.
4. `listBills` fetches bill headers joined to group names, then all lines for
   those bills in a single `inArray` query — **no N+1** — and groups lines in JS.
5. Pages format money at render time.

**Write path (new bill):**

1. `<form action={createBillAction}>` posts `FormData`.
2. The action validates every field (section 3.5) and redirects with an error on
   failure.
3. `createBill` inserts the header and lines in one transaction.
4. `revalidatePath("/")` and `revalidatePath("/bills")` invalidate cached route
   data.
5. `redirect("/bills")`.

### 5.4 Next.js conventions

- App Router with `src/`.
- Pages are async server components; `searchParams` is awaited (`Promise<...>`
  in this Next version).
- Server Actions marked with `"use server"`; anything non-async must live in a
  separate module (`bill-form.ts`).
- No Cache Components; DB-reading pages are explicitly dynamic.
- Styling is deliberately plain CSS (`globals.css`) with CSS variables. This
  commit removed the Tailwind v4 / shadcn scaffold (`components.json` remained
  but unused, `tw-animate-css` and `shadcn` deps were dropped) to keep the first
  testable slice small.

### 5.5 Environment & operations

- Connection string comes from `DATABASE_URL`.
  `src/lib/db.ts` reads it directly; `scripts/seed.ts` and `drizzle.config.ts`
  load `.env.local` then `.env` via `dotenv`, because only Next.js loads
  `.env.local` automatically.
- Scripts: `dev`, `build`, `start`, `test` (Vitest), `typecheck`,
  `db:generate`, `db:migrate`, `db:seed`.
- `.env*` is git-ignored; secrets are never committed.

---

## 6. Testing strategy

Two layers, both fast and DB-real where it matters.

**Pure unit tests — `src/lib/split.test.ts`**

- leftovers go to the lowest ids; shares always sum to the total
- a bill creates debts from non-payers to the payer
- a payment reduces the corresponding debt
- voided bills are ignored
- `iOwe` / `owedToMe` / `sumDebts` slice the debt list correctly

**Integration tests — `src/lib/ledger.test.ts`**

- Runs the **real generated migration** and real SQL against in-memory
  **PGlite**, so no Docker or live database is required.
- Seeds the sample ledger and asserts the exact three debts (section 4).
- Asserts net positions across all groups sum to zero.
- Asserts the SQL bill total matches the JS-computed total and ordering
  (newest first).
- Asserts a new bill changes balances and voiding it restores them exactly.
- Asserts an invalid line rolls back the whole bill.
- Asserts DB constraints: self-payment, non-positive payment, negative price.

`src/tests/split.test.ts` still imports `src/lib_backup/split.ts` and is a
leftover from the pre-refactor layout.

---

## 7. Known limitations / planned work (as of this commit)

- **No auth.** `created_by` exists but is always `null`; the action trusts the
  form for which group paid. TODO in code: take the group from the Better Auth
  session instead.
- **No UI for payments.** Payments can be inserted (and are seeded) but there is
  no form; dashboard only lists them.
- **No UI for voiding** bills or payments, and no edit flow.
- **`updated_at` is not maintained** by any code path yet.
- **Split is fixed to "equal across all groups".** Per-group participants,
  weights, or "only people who ate" are not modeled.
- **Adding a group re-splits all history**, since shares are derived from the
  current group list.
- **No catalog/items table**; line names are free text snapshots.
- **Form is fixed at 8 item rows** and does not add rows dynamically.
- **Pairwise netting is not debt simplification** across more than two parties
  (it does not minimize the number of transfers).
- `src/lib_backup/` and the unused `src/tests/split.test.ts` should eventually be
  deleted.
