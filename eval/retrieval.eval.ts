/**
 * Retrieval evaluation against the real stack (Postgres + Voyage; OpenRouter
 * with EVAL_LLM=1). Ingests eval/fixtures into a throwaway document owned by a
 * dedicated eval user, checks each golden question's expected text appears in
 * the top-k chunks, prints the hit rate, and deletes the document again.
 *
 *   npm run eval              # retrieval only (cheap)
 *   EVAL_LLM=1 npm run eval   # also generate answers and check they cite sources
 */
import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import nextEnv from "@next/env";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
// Next skips .env.local when NODE_ENV=test (vitest's default), so load as development.
const env = process.env as Record<string, string | undefined>;
const nodeEnv = env.NODE_ENV;
env.NODE_ENV = "development";
nextEnv.loadEnvConfig(path.join(here, ".."));
env.NODE_ENV = nodeEnv;

const { query, queryOne, getPool } = await import("@/lib/db");
const { processDocument } = await import("@/lib/process-document");
const { retrieveChunks } = await import("@/lib/retrieval");
const { streamGroundedAnswer } = await import("@/lib/llm");

type Golden = { fixture: string; topK: number; cases: { q: string; expect: string }[] };
const golden = JSON.parse(fs.readFileSync(path.join(here, "golden.json"), "utf8")) as Golden;
const MIN_HIT_RATE = Number(process.env.EVAL_MIN_HIT_RATE ?? 0.9);
/** Pause between questions (e.g. 45000 on Voyage's 3-requests/minute free tier). */
const PACE_MS = Number(process.env.EVAL_PACE_MS ?? 0);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let documentId = "";

beforeAll(async () => {
  const user = await queryOne<{ id: string }>(
    `INSERT INTO users (clerk_user_id, email) VALUES ('eval-harness', 'eval@documind.local')
     ON CONFLICT (clerk_user_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
  );
  documentId = randomUUID();
  const filename = path.basename(golden.fixture);
  await query(
    `INSERT INTO documents (id, user_id, filename, file_url, status) VALUES ($1, $2, $3, 'eval', 'queued')`,
    [documentId, user!.id, filename],
  );
  await processDocument(documentId, fs.readFileSync(path.join(here, golden.fixture)), filename);
  const doc = await queryOne<{ status: string; error_message: string | null }>(
    `SELECT status, error_message FROM documents WHERE id = $1`,
    [documentId],
  );
  if (doc?.status !== "ready") throw new Error(`Ingestion failed: ${doc?.error_message}`);
}, 300_000);

afterAll(async () => {
  if (documentId) await query(`DELETE FROM documents WHERE id = $1`, [documentId]);
  await getPool().end();
});

describe("retrieval quality", () => {
  it(`finds the expected passage for ≥${MIN_HIT_RATE * 100}% of golden questions`, async () => {
    let hits = 0;
    for (const [i, c] of golden.cases.entries()) {
      if (i > 0 && PACE_MS) await sleep(PACE_MS);
      const chunks = await retrieveChunks({ documentId }, c.q, golden.topK);
      const rank = chunks.findIndex((ch) => ch.content.includes(c.expect));
      if (rank >= 0) hits++;
      console.log(`${rank >= 0 ? "HIT " : "MISS"} rank=${rank >= 0 ? rank + 1 : "-"}  ${c.q}`);
    }
    const rate = hits / golden.cases.length;
    console.log(`hit rate: ${hits}/${golden.cases.length} = ${(rate * 100).toFixed(0)}%`);
    expect(rate).toBeGreaterThanOrEqual(MIN_HIT_RATE);
  }, 180_000 + golden.cases.length * PACE_MS);

  it.runIf(process.env.EVAL_LLM === "1")("answers with citations", async () => {
    const c = golden.cases[0]!;
    if (PACE_MS) await sleep(PACE_MS);
    const chunks = await retrieveChunks({ documentId }, c.q, golden.topK);
    let streamed = "";
    const result = await streamGroundedAnswer({ question: c.q, chunks, onToken: (t) => (streamed += t) });
    console.log(`answer: ${result.content}`);
    expect(streamed).toBe(result.content);
    expect(result.citations.length).toBeGreaterThan(0);
    expect(result.content).toMatch(/27/);
  }, 120_000);
});
