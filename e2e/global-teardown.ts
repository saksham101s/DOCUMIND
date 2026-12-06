import pg from "pg";
import { E2E_EMAIL, loadAppEnv } from "./env";

/** Remove any documents the e2e user left behind (e.g. after a failed run). */
export default async function globalTeardown(): Promise<void> {
  loadAppEnv();
  let url = process.env.DATABASE_URL;
  if (!url) return;
  if ((url.match(/@/g) ?? []).length > 1) {
    const at = url.lastIndexOf("@");
    const userPass = url.slice(0, at);
    const colon = userPass.indexOf(":", userPass.indexOf("://") + 3);
    url = userPass.slice(0, colon + 1) + encodeURIComponent(userPass.slice(colon + 1)) + url.slice(at);
  }
  const pool = new pg.Pool({ connectionString: url, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 20_000 });
  try {
    const res = await pool.query(
      `DELETE FROM documents WHERE user_id IN (SELECT id FROM users WHERE email = $1)`,
      [E2E_EMAIL],
    );
    if (res.rowCount) console.log(`e2e teardown: removed ${res.rowCount} leftover document(s)`);
    await pool.query(
      `DELETE FROM workspaces WHERE NOT is_default AND user_id IN (SELECT id FROM users WHERE email = $1)`,
      [E2E_EMAIL],
    );
  } finally {
    await pool.end();
  }
}
