/**
 * Live feature check (real Postgres, Voyage, OpenRouter): DOCX section locators,
 * OCR of a scanned PDF, ingestion summaries, and library (multi-document) chat.
 * Uses ~5 LLM requests and paces Voyage calls for its free tier. `npm run eval`.
 */
import { randomUUID } from "crypto";
import fs from "fs";
import nextEnv from "@next/env";
import { afterAll, expect, it } from "vitest";
const env = process.env as Record<string, string | undefined>;
env.NODE_ENV = "development"; nextEnv.loadEnvConfig(process.cwd()); env.NODE_ENV = "test";
const { query, queryOne, getPool } = await import("@/lib/db");
const { processDocument } = await import("@/lib/process-document");
const { retrieveChunks } = await import("@/lib/retrieval");
const { streamGroundedAnswer, CHAT_MODEL } = await import("@/lib/llm");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ids: string[] = [];
let userId = "";

async function ingest(path: string, filename: string) {
  const id = randomUUID(); ids.push(id);
  await query(`INSERT INTO documents (id, user_id, filename, file_url, status) VALUES ($1,$2,$3,'eval','queued')`, [id, userId, filename]);
  const t0 = Date.now();
  await processDocument(id, fs.readFileSync(path), filename);
  const doc = await queryOne<{ status: string; error_message: string | null; summary: string | null; suggested_questions: string[] | null }>(
    `SELECT status, error_message, summary, suggested_questions FROM documents WHERE id = $1`, [id]);
  const chunks = await query<{ page_number: number | null; section: string | null; content: string }>(
    `SELECT page_number, section, left(content, 70) AS content FROM document_chunks WHERE document_id = $1 ORDER BY chunk_index`, [id]);
  console.log(`\n## ${filename}: ${doc?.status} ${doc?.error_message ?? ""} (${Date.now() - t0}ms)\nsummary: ${doc?.summary}\nquestions: ${JSON.stringify(doc?.suggested_questions)}`);
  for (const c of chunks) console.log(`  chunk page=${c.page_number} section=${c.section} | ${c.content.replace(/\n/g, " ")}`);
  return { id, doc, chunks };
}

afterAll(async () => {
  if (ids.length) await query(`DELETE FROM documents WHERE id = ANY($1::uuid[])`, [ids]);
  await getPool().end();
});

it("docx sections, OCR, summaries, library chat", async () => {
  console.log("chat model:", CHAT_MODEL);
  userId = (await queryOne<{ id: string }>(
    `INSERT INTO users (clerk_user_id, email) VALUES ('eval-live', 'eval-live@documind.local')
     ON CONFLICT (clerk_user_id) DO UPDATE SET email = EXCLUDED.email RETURNING id`))!.id;

  const docx = await ingest("lib/__fixtures__/sections.docx", "field-guide.docx");
  expect(docx.doc?.status).toBe("ready");
  expect(docx.chunks.some((c) => c.section === "Equipment")).toBe(true);

  await sleep(25_000);
  const scan = await ingest("eval/fixtures/memo-scan.pdf", "memo-scan.pdf");
  expect(scan.doc?.status).toBe("ready");
  expect(scan.chunks.map((c) => c.content).join(" ")).toMatch(/MARIGOLD/);

  await sleep(25_000);
  const chunks = await retrieveChunks({ userId }, "Where is the emergency assembly point and what is the launch code word?", 6);
  console.log("\nlibrary retrieval:", chunks.map((c) => `${c.filename} p=${c.page_number} s=${c.section}`));
  expect(new Set(chunks.map((c) => c.filename)).size).toBe(2);

  let streamed = "";
  const result = await streamGroundedAnswer({
    question: "Where is the emergency assembly point and what is the launch code word?",
    chunks, multiDocument: true, onToken: (t) => (streamed += t),
  });
  console.log("\nanswer:\n" + result.content + "\ncitations:", JSON.stringify(result.citations.map((c) => [c.ref, c.filename, c.page_number, c.section])));
  expect(result.content).toMatch(/Gate C/);
  expect(result.content).toMatch(/MARIGOLD/i);
  expect(result.citations.length).toBeGreaterThanOrEqual(2);
}, 400_000);
