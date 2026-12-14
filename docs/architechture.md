# Bill Split --- Architecture

This document describes the code organization, application request
flows, testing strategy, and known implementation limitations as of the
source commit.

# Bill Split

Source of truth: commit `59a91f0c0981797fbad52fcc9b4b2551201db14f`
("minimum business logic and ui to test first", 2026-12-14).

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

Key point: all arithmetic lives in `src/lib/split.ts` as **pure
functions with no DB imports**. `queries.ts` loads minimal inputs and
delegates. The UI never computes a balance itself; it only slices the
debt list (`iOwe`, `owedToMe`) and formats money.

### 5.2 Files

---

path role

---

`src/lib/schema.ts` table definitions, FKs, indexes,
checks

`src/lib/db.ts` Drizzle client over a `pg` `Pool`;
pool cached on `globalThis` in
non-production so `next dev` hot
reloads don't leak connections

`src/lib/queries.ts` read model; `AnyDb` type accepts
both node-postgres and PGlite

`src/lib/create-bill.ts` single write path for bills,
transactional

`src/lib/split.ts` pure split / netting logic and
types

`src/lib/format.ts` `formatRupiah`, `todayJakarta`

`src/lib/bill-form.ts` `LINE_ROWS` constant (kept out of
`actions.ts` because a
`"use server"` module may only
export async functions)

`src/app/actions.ts` `"use server"` form handler:
validate → write → revalidate →
redirect

`src/app/page.tsx` dashboard, `?group=<id>` tab
filter, per-group cards

`src/app/bills/page.tsx` active bills with item tables and
computed shares

`src/app/bills/new/page.tsx` new-bill form, error display

`src/lib/seed-data.ts` sample groups/bills/payment

`scripts/seed.ts` CLI seed runner, guards against
re-seeding

`drizzle.config.ts` drizzle-kit config, loads
`.env.local` then `.env`

`drizzle/` generated migration +
journal/snapshot

`src/lib_backup/*` pre-refactor copies of the old
scaffold (`db`, `schema`, `split`,
`utils`) --- not imported by app
code; kept only for comparison

---

### 5.3 Request flows

**Read path (every page):**

1.  RSC renders on the server with
    `export const dynamic = "force-dynamic"`, so no ledger is ever
    prerendered at build time.
2.  Queries run in parallel with `Promise.all` (`listGroups`,
    `getDebts`, `listBills`, `listPayments`).
3.  `getDebts` → `loadLedgerInputs` loads bill totals (one grouped SQL
    query, `bigint`-safe) and payments (one query), then calls
    `pairBalances` with the full group id list.
4.  `listBills` fetches bill headers joined to group names, then all
    lines for those bills in a single `inArray` query --- **no N+1** ---
    and groups lines in JS.
5.  Pages format money at render time.

**Write path (new bill):**

1.  `<form action={createBillAction}>` posts `FormData`.
2.  The action validates every field (section 3.5) and redirects with an
    error on failure.
3.  `createBill` inserts the header and lines in one transaction.
4.  `revalidatePath("/")` and `revalidatePath("/bills")` invalidate
    cached route data.
5.  `redirect("/bills")`.

### 5.4 Next.js conventions

- App Router with `src/`.
- Pages are async server components; `searchParams` is awaited
  (`Promise<...>` in this Next version).
- Server Actions marked with `"use server"`; anything non-async must
  live in a separate module (`bill-form.ts`).
- No Cache Components; DB-reading pages are explicitly dynamic.
- Styling is deliberately plain CSS (`globals.css`) with CSS
  variables. This commit removed the Tailwind v4 / shadcn scaffold
  (`components.json` remained but unused, `tw-animate-css` and
  `shadcn` deps were dropped) to keep the first testable slice small.

### 5.5 Environment & operations

- Connection string comes from `DATABASE_URL`. `src/lib/db.ts` reads
  it directly; `scripts/seed.ts` and `drizzle.config.ts` load
  `.env.local` then `.env` via `dotenv`, because only Next.js loads
  `.env.local` automatically.
- Scripts: `dev`, `build`, `start`, `test` (Vitest), `typecheck`,
  `db:generate`, `db:migrate`, `db:seed`.
- `.env*` is git-ignored; secrets are never committed.

---

## 6. Testing strategy

Two layers, both fast and DB-real where it matters.

**Pure unit tests --- `src/lib/split.test.ts`**

- leftovers go to the lowest ids; shares always sum to the total
- a bill creates debts from non-payers to the payer
- a payment reduces the corresponding debt
- voided bills are ignored
- `iOwe` / `owedToMe` / `sumDebts` slice the debt list correctly

**Integration tests --- `src/lib/ledger.test.ts`**

- Runs the **real generated migration** and real SQL against in-memory
  **PGlite**, so no Docker or live database is required.
- Seeds the sample ledger and asserts the exact three debts (section
  4).
- Asserts net positions across all groups sum to zero.
- Asserts the SQL bill total matches the JS-computed total and
  ordering (newest first).
- Asserts a new bill changes balances and voiding it restores them
  exactly.
- Asserts an invalid line rolls back the whole bill.
- Asserts DB constraints: self-payment, non-positive payment, negative
  price.

`src/tests/split.test.ts` still imports `src/lib_backup/split.ts` and is
a leftover from the pre-refactor layout.

---

## 7. Known limitations / planned work (as of this commit)

- **No auth.** `created_by` exists but is always `null`; the action
  trusts the form for which group paid. TODO in code: take the group
  from the Better Auth session instead.
- **No UI for payments.** Payments can be inserted (and are seeded)
  but there is no form; dashboard only lists them.
- **No UI for voiding** bills or payments, and no edit flow.
- **`updated_at` is not maintained** by any code path yet.
- **Split is fixed to "equal across all groups".** Per-group
  participants, weights, or "only people who ate" are not modeled.
- **Adding a group re-splits all history**, since shares are derived
  from the current group list.
- **No catalog/items table**; line names are free text snapshots.
- **Form is fixed at 8 item rows** and does not add rows dynamically.
- **Pairwise netting is not debt simplification** across more than two
  parties (it does not minimize the number of transfers).
- `src/lib_backup/` and the unused `src/tests/split.test.ts` should
  eventually be deleted.
