# AGENTS.md

## Project Overview

This is a shared-expense ledger built with:

- Next.js App Router
- React Server Components
- TypeScript
- Drizzle ORM
- PostgreSQL
- Better Auth (planned)

## Core Principles

- Store facts, derive balances.
- Bills, bill lines, and payments are the
  only stored financial facts.
- Never persist calculated balances.
- All monetary values use integer rupiah.
- All dates use Asia/Jakarta conventions.

## Architecture Rules

- Keep business calculations in src/lib/split.ts.
- Domain logic must remain pure and independent
  of database imports.
- Database queries belong in src/lib/queries.ts.
- Writes must use server-side validation.
- Bill creation must be transactional.
- Do not calculate balances inside UI components.

## Testing Requirements

- Run unit tests after changing domain logic.
- Run integration tests after changing database logic.
- Preserve existing financial invariants.
- Test rounding, overpayments, and voided records.

## Important Constraints

- Do not introduce cached balance columns.
- Do not hard-delete bills or payments.
- Do not silently change historical split behavior.
- Review docs/business-logic.md before changing
  financial calculations.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
