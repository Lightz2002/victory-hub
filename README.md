This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

```bash
npm install
cp .env.example .env    # then set DATABASE_URL
npm run db:migrate
npm run db:seed
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

Useful scripts:

- `npm run db:generate` — generate a migration after changing `src/lib/schema.ts`
- `npm run db:migrate` — apply migrations (tables only, no data)
- `npm run db:seed` — insert sample groups, bills and one payment
- `npm run db:fresh` — drop everything, migrate and seed
- `npm test` — Vitest (unit tests + PGlite integration tests)
- `npm run typecheck` — `tsc --noEmit`

## Payments

Record a payment at `/payments/new`, or from the "Record payment" link next to a
debt on the dashboard. `/payments` lists recorded payments and lets you void one.

### Overpayment rule

A payment must settle a real debt: it goes from the group that owes to the group
that is owed, and it may not exceed the current debt. Paying exactly the debt is
allowed; one rupiah more is rejected. This catches the most common entry mistakes
(an extra zero, or the payment entered the wrong way round) before they silently
create a reverse debt.

To allow prepayments/overpayments instead, remove the amount-vs-debt check in
`recordPayment` (`src/lib/record-payment.ts`). `pairBalances` already nets a
pair in either direction, so an overpayment simply flips who owes whom; you would
then need to decide how a credit is shown in the UI.

### Known limitation: concurrent payments

The "is it too much" check and the insert are separate steps, so two payments
submitted at the same instant could both pass and overpay a debt. Fixing this
needs a transaction or lock that re-reads the ledger before inserting.

Payments are never deleted. Voiding sets `voided_at`, which removes the payment
from `/payments` and makes balance calculations ignore it.
