// Applies db/migrations/*.sql in order, once each, tracked in schema_migrations.
// Usage: npm run db:migrate   (reads DATABASE_URL from .env.local like Next.js does)
import { createRequire } from "module";
import fs from "fs";
import path from "path";

const require = createRequire(import.meta.url);
require("@next/env").loadEnvConfig(process.cwd());
const { Pool } = require("pg");

function normalizeUrl(url) {
  // Same fix as lib/db.ts: encode an unescaped '@' inside the password.
  if ((url.match(/@/g) || []).length <= 1) return url;
  const at = url.lastIndexOf("@");
  const userPass = url.slice(0, at);
  const colon = userPass.indexOf(":", userPass.indexOf("://") + 3);
  if (colon === -1) return url;
  return userPass.slice(0, colon + 1) + encodeURIComponent(userPass.slice(colon + 1)) + url.slice(at);
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}
const remote = /supabase\.(co|com)|neon\.tech|railway|render\.com/.test(url);
const pool = new Pool({ connectionString: normalizeUrl(url), ssl: remote ? { rejectUnauthorized: false } : undefined });

const dir = path.join(process.cwd(), "db", "migrations");
const files = fs.readdirSync(dir).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();

const client = await pool.connect();
try {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  const done = new Set((await client.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
  let applied = 0;
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), "utf8");
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
      await client.query("COMMIT");
      console.log(`applied ${file}`);
      applied++;
    } catch (err) {
      await client.query("ROLLBACK");
      console.error(`FAILED ${file}: ${err.message}`);
      process.exitCode = 1;
      break;
    }
  }
  if (applied === 0 && !process.exitCode) console.log("Database is up to date.");
} finally {
  client.release();
  await pool.end();
}
