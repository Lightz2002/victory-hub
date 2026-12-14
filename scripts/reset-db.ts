import { config } from "dotenv";
import { Pool } from "pg";

// Load env first, same order as scripts/seed.ts.
config({ path: ".env.local" });
config();

// Drops every table in `public` AND drizzle-kit's migration bookkeeping
// (`drizzle.__drizzle_migrations`). Both must go: if the bookkeeping survives
// while `public` is recreated, `db:migrate` believes the migration is already
// applied and creates no tables.
async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local first.");
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  try {
    await pool.query("DROP SCHEMA IF EXISTS public CASCADE");
    await pool.query("CREATE SCHEMA public");
    await pool.query("DROP SCHEMA IF EXISTS drizzle CASCADE");
    console.log("Dropped public schema and drizzle migration bookkeeping.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
