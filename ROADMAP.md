# DocuMind — Gap Analysis & Improvement Roadmap

> Written 2026-12-04 after a full code read + live checks. Ordered by priority.
> Each gap: **what's wrong** → **fix (recommended)** → *alternatives*.

## Status (updated 2026-12-06, branch `feat/openrouter-and-roadmap`)

| Item | Status |
|---|---|
| 0.1 Supabase | ✅ resumed by owner (auto-pause will recur on free tier) |
| 0.2 LLM | ✅ **OpenRouter free NVIDIA Nemotron models** by default (no credit needed; 50 requests/day free, 1,000/day after $10). Paid models via `OPENROUTER_MODEL` |
| 0.3 Migration 001 | ✅ applied via new `npm run db:migrate` (+ 002) |
| 0.4 Vulnerabilities | ✅ Next 16.5.0, lockfile regenerated with npm 11 → `0 vulnerabilities` |
| 1.1 Sync ingestion | ✅ `after()` + 202; durable queue still an option for serverless |
| 1.2 Partial chunks / retry | ✅ idempotent processing + Retry button (`/reprocess`) |
| 1.3 Rate limits | ✅ per-user daily quotas |
| 1.4 Public bucket | ✅ private; signed-URL file route |
| 1.5 Raw error text | ✅ `UserFacingError` / `handleApiError` everywhere |
| 1.6 Orphan messages / abort | ✅ atomic save after answer; upstream aborted on disconnect/Stop |
| 1.7 Voyage retries | ✅ `fetchWithRetry` (also OpenRouter) |
| 1.8 Clerk deprecation | ✅ resource-based checks; warning gone |
| 1.9 DB TLS | ✅ optional verification via `DATABASE_SSL_CA` (needs owner to add the cert) |
| 2.1 Memory + rewrite | ✅ |
| 2.2 Hybrid + rerank | ✅ (migration 002) |
| 2.3 Newer model | ✅ Nemotron 3 Ultra 550B (free); benchmarked against the other 3 free NVIDIA models |
| 2.4 Native citations | ⏸ not portable over OpenRouter; `[n]` parsing kept (now with ref numbers) |
| 2.5 OCR | ✅ free: pages rendered locally → vision model (verified live). ✅ DOCX section locators |
| 2.6 Eval harness | ✅ `npm run eval` |
| P3 | ✅ viewer link, multiple chats, Markdown, Stop, real upload progress, multi-file, **library (multi-document) chat**, **document summaries + suggested questions** |
| P4 | ✅ CI (+ manual e2e job), route tests, `.env.example`, README, deps cleanup, migration runner, `/api/health` (+ free quota), **Playwright e2e** (passing), **structured logging**, **DEPLOY.md** |

### Remaining owner actions
- Optional: $10 OpenRouter credit raises free-model limit from 50 to 1,000 requests/day.
- Add a payment method on Voyage (free tier = 3 requests/min; free tokens still apply).
- Consider Supabase Pro / Neon to avoid auto-pause.
- Optional: set `DATABASE_SSL_CA`; add `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` as a GitHub secret for CI
  (plus the other keys as secrets to run the manual e2e job).

### Not done (deliberately)
- 2.4 provider-native citations: not portable across OpenRouter models; `[n]` parsing works with all of them.
- Durable job queue: only needed for serverless + very long PDFs; see `DEPLOY.md`.

## P0 — Blockers (app cannot do its core job today)

| # | Gap | Fix | Alternatives |
|---|---|---|---|
| 0.1 | **Supabase paused again** — DB returns `tenant/user … not found` (free tier pauses after ~7 days idle). Dashboard/API 500 once signed in. | Resume project in Supabase dashboard. | Supabase Pro (no auto-pause); Neon (pgvector, scales to zero but wakes automatically); scheduled keep-alive ping. |
| 0.2 | **Anthropic key invalid** (401 `invalid x-api-key`, was "no credits" in Oct). Chat cannot answer. | New key + credits at console.anthropic.com. | Provider abstraction in `lib/anthropic.ts` so Gemini (key already present) can be a fallback. |
| 0.3 | **Migration 001 not applied** — old IVFFlat index still drops retrieval results. | `psql "$DATABASE_URL" -f db/migrations/001_fix_retrieval_indexes.sql` | — |
| 0.4 | **9 vulnerabilities**: `next ≤16.4.4` (7 moderate advisories), `cross-spawn` (critical, Windows-only, dev tooling), `typescript-eslint`/`minimatch` (dev). | `next` + `eslint-config-next` → `16.5.0`, refresh lockfile, re-run full verify. | — |

## P1 — Reliability & security

| # | Gap | Fix | Alternatives |
|---|---|---|---|
| 1.1 | Ingestion runs **synchronously inside the upload request** (no `maxDuration` on that route) → big PDFs time out. | Return `202` right after storage+insert, run `processDocument` in Next's `after()` (docs: `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md`). Dashboard polling already handles `queued/processing`. | Real queue: Inngest / Trigger.dev / Supabase Queues (pgmq) — needed if hosting on serverless with long jobs. |
| 1.2 | **Failed ingestion leaves partial chunks**; no retry button. | Delete chunks for the doc at start of `processDocument`; add `POST /api/documents/[id]/reprocess` + "Retry" on error cards. | Insert all chunks in one transaction. |
| 1.3 | **No rate limits / quotas** on chat + upload → unbounded Voyage/Anthropic spend. | Per-user limits in Postgres (count messages/uploads per day). | Upstash Ratelimit; Clerk metadata plan tiers. |
| 1.4 | **Storage bucket is public** (OPEN-4). | Make private; serve via signed URLs when a viewer is added. | — |
| 1.5 | Upload route returns raw `err.message` to client (can leak Voyage/DB internals). | Map known errors to friendly text; log the rest. | — |
| 1.6 | Chat: if generation fails, the **user message stays orphaned**; client disconnect doesn't abort the Anthropic stream (wasted tokens). | Insert user+assistant together after success (or mark failed); pass `request.signal` to the SDK stream. | — |
| 1.7 | No retry/backoff on Voyage `429`/5xx. | Small retry wrapper with exponential backoff in `lib/embeddings.ts`. | — |
| 1.8 | Clerk `createRouteMatcher` is **deprecated** (warning at dev start). | Per-page `auth()` checks (pages already call `requireDbUser`), slim `proxy.ts`. | — |
| 1.9 | `ssl: { rejectUnauthorized: false }` in `lib/db.ts`. | Use Supabase CA cert. | Accept risk (common for pooler). |

## P2 — Answer quality (the core value of a RAG app)

| # | Gap | Fix | Alternatives |
|---|---|---|---|
| 2.1 | **No conversation memory** — follow-ups ("what about the second one?") retrieve badly and the model sees no history. | Send last N turns to Claude; rewrite follow-up into a standalone query before embedding. | — |
| 2.2 | Pure vector search, fixed top-5, no threshold → misses exact terms (names, codes, numbers). | **Hybrid search**: Postgres `tsvector` full-text + vector, merged with reciprocal-rank fusion; then Voyage `rerank` top-20→5. | Increase k + similarity cutoff only (cheaper, weaker). |
| 2.3 | Older model `claude-sonnet-4-6`. | Evaluate current Sonnet (`claude-sonnet-5-5`) on a small Q&A set before switching. | Haiku for cheap tier. |
| 2.4 | Citations via regex `[n]` parsing. | Anthropic's native citations (search-result / document content blocks) for exact cited spans. | Keep regex (works today). |
| 2.5 | Scanned/image PDFs fail ("No readable text"). DOCX has no page numbers. | OCR fallback (e.g. Claude PDF/vision input, or Tesseract); DOCX section headings as locators. | — |
| 2.6 | No evaluation harness — can't tell if a change helps. | Small golden Q&A set per sample doc + script that scores retrieval hit-rate. | — |

## P3 — Product features

- **Document viewer** with citation click → jump to page & highlight (`file_url` is stored but unused).
- **Multiple chats per document** (schema supports it; UI uses latest only) + "New chat".
- **Multi-document / collection chat** (would need an HNSW index + user-scoped filter — see FIX-4 note).
- Proper **Markdown rendering** (`react-markdown` + `remark-gfm`): numbered lists, tables, code.
- **Stop generating**, regenerate, real upload progress (XHR `upload.onprogress`), multi-file upload.
- Document-level summary generated at ingestion; suggested questions derived from the doc.

## P4 — Engineering hygiene

- **CI**: GitHub Actions running `tsc`, lint, tests, build on every push.
- **Tests**: API route tests (mock `requireDbUser`/db) incl. the IDOR checks; Playwright e2e for upload→chat.
- `.env.example` (no secrets); update README (still says Claude 3.5 Sonnet + IVFFlat).
- Remove unused deps `bcrypt`, `@supabase/supabase-js`; move `vitest`, `@types/*` to devDependencies.
- Migration runner (`npm run db:migrate`) instead of manual psql.
- Structured logging + `/api/health` (DB, storage, Voyage, Anthropic reachability).
- Deployment target decided (Vercel vs. container) — affects 1.1.

## Suggested order
1. P0 (owner actions + Next upgrade) → end-to-end test upload → chat → citations.
2. 1.1, 1.2, 1.6, 1.3 (make ingestion/chat robust and cost-safe).
3. 2.1 + 2.2 + 2.6 (biggest quality jump), then 2.3.
4. CI + tests, then P3 features by owner priority.
