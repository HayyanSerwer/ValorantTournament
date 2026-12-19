import env from "@next/env";
import { neon } from "@neondatabase/serverless";

env.loadEnvConfig(process.cwd());
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required.");
  process.exitCode = 1;
} else {
  try {
    const sql = neon(process.env.DATABASE_URL);
    await sql`CREATE TABLE IF NOT EXISTS tournament_store (
      name text PRIMARY KEY,
      value jsonb NOT NULL,
      version integer NOT NULL DEFAULT 0
    )`;
    console.log("Postgres storage is ready.");
  } catch (error) {
    console.error("Postgres setup failed:", error.message);
    process.exitCode = 1;
  }
}
