# Family bills app

Stack: Next.js (App Router, src/), TypeScript, Tailwind, shadcn/ui,
Drizzle + Neon Postgres, Better Auth, deployed on Netlify.

Rules:

- Money is stored as integer rupiah. Never use floats.
- Balances are calculated from expenses and settlements, never stored.
- Time zone is Asia/Jakarta.
- Do not enable Cache Components.
- Balance logic lives in src/lib/balances.ts and must have Vitest tests.
- Keep changes small. Don't add libraries without asking.
- Never commit .env files or secrets.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
