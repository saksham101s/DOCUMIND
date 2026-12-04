import { NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { storageReachable } from "@/lib/storage";

/**
 * Liveness/readiness check. Returns only booleans (no error text or config).
 * 200 when the database and storage are reachable, else 503.
 */
export async function GET() {
  const [database, storage] = await Promise.all([
    queryOne("SELECT 1 AS ok").then(() => true, () => false),
    storageReachable().catch(() => false),
  ]);
  const checks = {
    database,
    storage,
    embeddingsConfigured: Boolean(process.env.VOYAGE_API_KEY),
    llmConfigured: Boolean(process.env.OPENROUTER_API_KEY || process.env.OPEN_ROUTER_API_KEY),
  };
  const ok = Object.values(checks).every(Boolean);
  return NextResponse.json({ ok, checks }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
