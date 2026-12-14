import { config } from "dotenv";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../src/lib/schema";
import { seedSampleData } from "../src/lib/seed-data";

// Load env first. This script builds its own pool so the order is guaranteed.
config({ path: ".env.local" });
config();

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local first.");
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool, { schema });

  try {
    const existing = await db.select({ id: schema.groups.id }).from(schema.groups).limit(1);
    if (existing.length > 0) {
      console.log("Groups already exist, skipping seed. Empty the tables first to re-seed.");
      return;
    }
    await seedSampleData(db);
    console.log("Seeded 3 groups, 3 bills and 1 payment.");
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
