# DocuMind — Issues Log

> Every issue found, how it was found, and how it was resolved. Append new entries; don't delete old ones.
> Status: ✅ fixed · ⚠️ open (needs owner action / decision)

## Audit run — 2026-10-28

Checks run: `npm ci`, `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build`, `npm audit`,
live connectivity probes (Postgres, Supabase Storage, Voyage), and a `next start` smoke test.

Baseline: tsc ✅ · tests 7/7 ✅ · build ✅ · **lint 7 errors + 1 warning** · **audit 12 vulns (1 critical)**.
After fixes: tsc ✅ · tests **10/10** ✅ · build ✅ · lint **0** · audit **0**.

---

### ✅ OPEN-1 — Supabase project unreachable (DB + Storage down) — resolved 2026-10-29
- **Found by:** connectivity probe. `DATABASE_URL` → `XX000 tenant/user postgres.<ref> not found`;
  `SUPABASE_URL` hostname does **not resolve in DNS** (ENOTFOUND).
- **Cause:** the Supabase project referenced in `.env.local` is paused, deleted, or the ref is wrong.
  Nothing in code can fix this.
- **To resolve:** restore the project in the Supabase dashboard (or create a new one), then update
  `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`; run `db/schema.sql`; create the
  `documents` storage bucket. For an existing DB also run `db/migrations/001_fix_retrieval_indexes.sql`.
- **2026-10-29:** owner resumed the project. Verified: DB connects, all 5 tables exist, `vector@0.8.2`,
  bucket `documents` exists. Data: 1 user, 1 ready doc, 11 chunks, 5 messages.
  **Migration 001 NOT yet applied** (old `document_chunks_embedding_idx` IVFFlat index still present) — needs owner OK.

### ⚠️ OPEN-2 — Anthropic API: key added, but account has no credits
- **Found by:** env check. `.env.local` has `GEMINI_API_KEY` but no `ANTHROPIC_API_KEY`; `lib/anthropic.ts`
  only uses Anthropic.
- **Interim fix:** `getClient()` now throws a clear `ANTHROPIC_API_KEY is not set` error (surfaced in
  the chat UI via the SSE `error` event) instead of an opaque SDK auth failure.
- **2026-10-29:** key added to `.env.local`. It authenticates, but the API returns 400
  `Your credit balance is too low to access the Anthropic API` (request `req_011CgVzwAT7sffVqbAUV3y9t`).
- **To resolve:** buy credits at console.anthropic.com → Plans & Billing, **or** switch the LLM to Gemini (owner decision).

### ⚠️ OPEN-4 — Storage bucket `documents` is public
- **Found by:** `listBuckets()` → `documents(public=true)`. Anyone with a file's URL can download a user's
  uploaded document (paths contain UUIDs, so they're hard to guess but not secret).
- **To resolve (owner decision):** make the bucket private in Supabase and switch `file_url` to signed URLs
  if the files are ever shown in the UI (nothing reads `file_url` today, so making it private breaks nothing).

### ✅ OPEN-3 — Node 20 deprecation — resolved (local Node is v22.23.5 as of 2026-12-04)
- supabase libs warn that Node ≤20 is deprecated. Recommend Node 22 LTS. (No longer *breaks* — see FIX-2.)

---

### ✅ FIX-1 — Security: chat IDOR (read/write other users' chats)
- **File:** `app/api/chat/route.ts`
- **Problem:** `GET` and `POST` trusted a client-supplied `chatId` without checking ownership. Any signed-in
  user could read another user's messages (`GET ?documentId=<own>&chatId=<victim>`) or append messages to
  another user's chat.
- **Fix:** both handlers now verify `chats.id = chatId AND document_id = documentId AND user_id = me`; else 404.

### ✅ FIX-2 — Supabase Storage crashed on Node 20
- **File:** `lib/storage.ts`, `package.json`
- **Problem:** `createClient()` from `@supabase/supabase-js` also boots Realtime, which throws
  `Node.js detected but native WebSocket not found` on Node < 22 → every upload/delete would 500.
- **Fix:** use `StorageClient` from `@supabase/storage-js` (added as a direct dependency) — storage only,
  no WebSocket. Same `.from(bucket).upload/getPublicUrl/list/remove` API.

### ✅ FIX-3 — Wrong citation page numbers for PDFs with blank pages
- **File:** `lib/text-extract.ts` (+ regression test in `lib/chunking.test.ts`)
- **Problem:** page texts were `.filter(Boolean)`-ed, so a blank page shifted every following page number
  down by one (citation "page 3" was really page 4).
- **Fix:** keep blank pages as `""`; `chunkByPages` already skips empty pages, so index+1 = real page.

### ✅ FIX-4 — Vector retrieval could return 0 / too few chunks
- **Files:** `db/schema.sql`, new `db/migrations/001_fix_retrieval_indexes.sql`
- **Problem:** an IVFFlat index (`lists = 100`) was created on an empty table (bad centroids) and queried
  with default `probes = 1` while filtering `WHERE document_id = …`. pgvector applies the filter *after*
  scanning one list, so a document's chunks were often missed → "No indexed content found" / weak answers.
- **Fix:** drop the global ANN index; add a btree index on `document_chunks(document_id)`. Search is always
  per-document (hundreds of rows) so an exact scan is fast with perfect recall. Also added lookup indexes
  for documents/chats/messages. Revisit (HNSW + iterative scans) only if cross-document search is added.

### ✅ FIX-5 — Critical Next.js vulnerabilities + 11 others
- **Problem:** `next@16.2.11` in the range of several critical/high advisories (RCE, SSRF, cache poisoning);
  transitive highs in xmldom, brace-expansion, js-yaml, nanoid, vite, zod, vitest.
- **Fix:** `next` + `eslint-config-next` → `16.4.3`, `vitest` → `4.1.12`; `npm audit fix` crashed with an
  npm bug (`reading 'edgesOut'`), so the lockfile was regenerated (`rm package-lock.json && npm install`).
  Result: `found 0 vulnerabilities`; build + tests green.

### ✅ FIX-6 — Upload size limit not enforced
- **File:** `app/api/documents/route.ts`
- **Problem:** UI says "up to 25MB" but server accepted anything.
- **Fix:** `MAX_UPLOAD_BYTES = 25MB` → 413 with a friendly message.

### ✅ FIX-7 — Chat created / user message saved even when retrieval found nothing
- **File:** `app/api/chat/route.ts`
- **Fix:** retrieve chunks **before** creating the chat and inserting the user message.

### ✅ FIX-8 — Document delete failed if storage cleanup failed
- **File:** `app/api/documents/[id]/route.ts`
- **Fix:** storage cleanup is now best-effort (`.catch` + log); DB delete always runs.

### ✅ FIX-9 — Slow ingestion: one DB round trip per chunk
- **File:** `lib/process-document.ts`
- **Fix:** one multi-row `INSERT` per embedding batch (32 chunks) instead of 32 inserts.

### ✅ FIX-10 — `/documents/[id]` redirected to a non-existent `/sign-in` on *any* error
- **File:** `app/documents/[id]/page.tsx`
- **Problem:** DB errors were swallowed and turned into a redirect to `/sign-in` (404 — Clerk uses modals).
- **Fix:** redirect to `/` only on `AuthError`; rethrow other errors so they surface.

### ✅ FIX-11 — Upload dropzone UX bugs
- **File:** `components/UploadDropzone.tsx`
- Same file couldn't be re-selected after an error (input value not reset) → reset `e.target.value`.
- Progress timers leaked when `fetch` threw → cleared in `finally`.
- A file that failed processing (status `error`) didn't appear until reload → list refreshes in `finally`.

### ✅ FIX-12 — Lint errors (7) + warning
- `ChatPanel.tsx`: setState-in-effect (history load rewritten as a cancellable effect), impure `Date.now()`
  temp ids → `useRef` counter, unused `useCallback` import.
- `DashboardClient.tsx`: initial fetch deferred via `queueMicrotask`.
- `lib/db.ts`, `lib/text-extract.ts`: `any` removed / narrowly disabled for pdf-parse's dual export shape.
- `app/api/chat/route.ts`: unused `assistantContent` removed.

### ✅ FIX-13 — Misleading model label
- `ChatPanel.tsx` said "Claude 3.5 Sonnet"; code uses `claude-sonnet-4-6`. Label → "Claude Sonnet".

### ✅ Added tests
- `lib/anthropic.test.ts` — `parseCitations` mapping, dedupe, out-of-range refs, excerpt truncation.
- `lib/chunking.test.ts` — blank-page page-number regression.

---

## Check run — 2026-12-04
- tsc ✅ · lint ✅ · tests 10/10 ✅ · smoke test `/`→200, `/dashboard`→307, `/api/documents`→401 ✅.
- ⚠️ **OPEN-1 regressed:** Supabase DB again returns `tenant/user postgres.<ref> not found` → project auto-paused. Resume it.
- ⚠️ **OPEN-2 changed:** Anthropic now 401 `invalid x-api-key` (request `req_011ChgzsG6MPnGtictamMxMu`) — key revoked/rotated.
- ⚠️ **OPEN-5 (new):** `npm audit` → 9 vulns. `next` 16.0.0–16.4.4: 7 moderate advisories (use-cache leaks, SVG image-opt bypass,
  Edge HttpOnly cookie exposure, response injection) — fix: upgrade to 16.5.0. `cross-spawn` critical (Windows batch-file injection;
  dev tooling only), `typescript-eslint`/`minimatch` moderate (dev only).
- ⚠️ **OPEN-6 (new):** Clerk warns `createRouteMatcher` is deprecated (used in `proxy.ts`).
- Note: `.env.local` uses CRLF line endings (harmless for Next; trips naive parsers in ad-hoc scripts).
- Found in review (logged in `ROADMAP.md`): failed ingestion leaves partial chunks; failed chat generation leaves an orphan
  user message; client disconnect doesn't abort the Anthropic stream; upload 500s echo raw internal error text.

## Fix session — 2026-12-04 (branch `feat/openrouter-and-roadmap`)
Verification after: tsc ✅ · lint ✅ · tests **34/34** ✅ · build ✅ · `npm audit` **0** · `/api/health` all true.

### ✅ OPEN-2 — LLM provider → OpenRouter
Replaced `@anthropic-ai/sdk` with `lib/llm.ts` (OpenRouter REST + SSE parser). Default `anthropic/claude-sonnet-5.5`,
fallback `google/gemini-3.8-flash`. Live streaming verified. ⚠️ Account balance is $0 (402 for larger requests).

### ✅ OPEN-5 — Vulnerabilities
Next/eslint-config-next 16.5.0. `npm install` crashed again with `reading 'edgesOut'` (npm 10.9 bug) → lockfile
regenerated with `npx npm@11 install` → 0 vulnerabilities.

### ✅ OPEN-6 — Clerk `createRouteMatcher` deprecated
`proxy.ts` is now `clerkMiddleware()` only; dashboard / document pages call `auth()` + `redirectToSignIn()`.

### ✅ OPEN-4 — Public bucket → private
`updateBucket('documents', {public:false})`. `file_url` now stores the storage path; `/api/documents/[id]/file`
checks ownership and 302s to a 10-minute signed URL.

### ✅ OPEN-1 follow-up — migrations applied
New runner `scripts/migrate.mjs` (`npm run db:migrate`, table `schema_migrations`). Applied 001 and new 002.

### ✅ FIX-14 — Image-only PDFs looked like they had text (OCR could never trigger)
- **Found by:** live OCR test. pdf-parse v2 `getText().text` contains `-- 1 of N --` page separators, so a scanned
  PDF returned 28 chars of "text".
- **Fix:** build `text` from per-page texts. Regression test `lib/text-extract.test.ts` with `lib/__fixtures__/scanned.pdf`.

### ✅ FIX-15 — Partial chunks left after failed ingestion / no retry
`processDocument` clears chunks first and on failure; never throws; stores a user-safe message. New Retry
(`POST /api/documents/[id]/reprocess`, atomic re-queue).

### ✅ FIX-16 — Orphan user message / empty chat when generation failed
User + assistant messages inserted in one statement after the answer; chat created lazily. Route test covers it.

### ✅ FIX-17 — Upstream LLM kept running after client disconnect
AbortController linked to `request.signal` and stream `cancel()`; Stop button saves the partial answer.

### ✅ FIX-18 — Internal error text leaked to clients
Upload route returned raw `err.message` (could include Voyage/DB bodies). Now `UserFacingError` + `handleApiError`.

### ✅ FIX-19 — Malformed IDs caused 500s
`isUuid` guards on all `[id]` routes and chat params → 404/400.

### ✅ FIX-20 — Upload trusted extension/MIME only
Magic-byte check (`hasValidSignature`); empty files rejected.

### ✅ Improvements (roadmap)
Background ingestion via `after()`; Voyage/OpenRouter retry with backoff; daily quotas; hybrid search + rerank;
conversation memory + query rewrite; OCR fallback; multiple chats per document; Markdown rendering; Stop;
real upload progress + multi-file; citation → open original at page; `/api/health`; CI; route tests; eval harness;
`.env.example`; README/ARCHITECTURE rewritten; removed unused `bcrypt`, `@supabase/supabase-js`; test deps → devDependencies.

### ⚠️ OPEN-7 — Voyage free tier: 3 requests/minute
- **Found by:** eval run → 429 "You have not yet added your payment method… 3 RPM and 10K TPM".
- **Mitigation:** retries honour `Retry-After`; `VOYAGE_RERANK=off` halves requests per question.
- **To resolve:** owner adds a payment method in the Voyage dashboard (free 200M tokens still apply).

### ✅ OPEN-8 — OpenRouter balance is $0 (resolved 2026-12-06 by free NVIDIA models)
`/api/v1/credits` → `total_credits: 0`. Small chat requests pass on the free allowance; requests with files
(OCR) require ≥ $0.50. **To resolve:** add credits at openrouter.ai/settings/credits.

## Session — 2026-12-06 (free NVIDIA models + rest of roadmap)
Verification: tsc ✅ · lint ✅ · tests **50/50** ✅ · build ✅ · audit **0** · **Playwright e2e 2/2** ✅ ·
live `eval/features.eval.ts` ✅.

### ✅ OPEN-8 — OpenRouter $0 balance → free NVIDIA models
Benchmarked all four free NVIDIA models on a grounded prompt (all correct, all cited `[1]`; also tested
refusal-when-absent, prompt-injection, query rewrite). Defaults now Ultra 550B / Super-VL / Lightning with
`reasoning: {enabled:false}`. Free limits (from OpenRouter docs): 20 req/min, 50 req/day (<$10 credit) or 1,000/day.

### ✅ FIX-21 — OCR required paid credit
PDF file inputs return 402 "requires at least $0.50 in balance for files" on any model. Now pages are rendered
to PNG locally (`pdf-parse` `getScreenshot`, `@napi-rs/canvas`) and sent as images (free). Verified live.

### ✅ FIX-22 — Retrying an exhausted daily quota
`fetchWithRetry` no longer retries 429s with `X-RateLimit-Remaining: 0` and a reset >60s away; users get
"Today's free AI quota is used up… resets at 00:00 UTC". Mid-stream `finish_reason: "error"` is surfaced.

### ✅ FIX-23 — Query-rewrite heuristic false positive
Found by a new unit test: "tier-one" tokenized to "one", a referential word → unnecessary LLM call.
Removed "one/ones" from the word list (covered by the "first/second… one" pattern).

### ✅ FIX-24 — Cold pooler connection timeouts
Live test hit `Connection terminated due to connection timeout` once (then 1.3s connects). `lib/db.ts` retries
once only when *connecting* timed out (query never sent → no double execution).

### ✅ Roadmap items completed
Library (multi-document) chat · ingestion summaries + suggested questions · DOCX section locators ·
structured JSON logging · DEPLOY.md · Playwright e2e (Clerk testing tokens; manual CI job) · health shows free quota.

### ⚠️ OPEN-7 (unchanged) — Voyage free tier 3 requests/minute
Still the main limiter (e2e/evals pace for it). Owner: add a payment method.

## 2026-12-06 (later) — Redesign + workspaces

### ✅ FIX-25 — Stale Next route types after moving pages into `app/(app)/`
`tsc` failed on `.next/types` validators that still pointed at the old routes. Fixed by clearing `.next` before
the type check. Any future route move needs the same.

### ✅ FIX-26 — Reader text repeated at chunk boundaries
Chunks overlap by about 50 tokens, so joining them doubled text. `lib/reader.ts` `stripOverlap` finds the
overlap with an adaptive probe (8–40 chars, searched in the last 1,200 chars). Unit tested.

### ✅ FIX-27 — Clerk `<UserProfile>` clipped inside the settings column
The embedded profile overflowed and cut off its "Update profile" button. Settings now shows a compact account
row that opens Clerk's profile dialog (`openUserProfile`) plus a sign-out button.

### ✅ FIX-28 — Doubled focus ring on text inputs
The global `:focus-visible` outline drew a second box inside the composer and palette. Inputs now rely on their
container's focus border.

### ✅ FIX-29 — Uneven borders in the welcome feature grid
Per-cell border rules broke at some column counts. Replaced with a `gap-px` hairline grid.

### ✅ FIX-31 — Answers without citation markers showed no sources
Found by the e2e run: the free Nemotron model answered correctly ("27 days") but wrote no `[n]` markers, so the
answer had no way to be checked. `parseCitations` now falls back to the top 2 reranked passages, marked
`inferred` and labelled "Related passages", unless the answer says the information isn't there. Unit tested.

### ✅ FIX-30 — Old e2e selectors
The e2e suite targeted the removed card UI. Rewritten for workspaces, the reader, the new menus and dialogs, and
a signed-out demo walkthrough. Teardown also removes leftover test workspaces.

## Noted, not changed (low priority / needs decision)
- ~~Ingestion runs synchronously inside the upload request — long PDFs may time out on serverless hosts.~~ — fixed 2026-12-04.
- ~~`file_url` uses `getPublicUrl` — broken link if the bucket is private (unused in UI today).~~ — fixed 2026-12-04.
- ~~ChatPanel renders numbered lists as bullets; tiny formatter (no code blocks, headings, links).~~ — fixed 2026-12-04.
- ~~No rate limiting on `/api/chat` or uploads (Voyage/Anthropic cost exposure).~~ — fixed 2026-12-04.
- ~~Model `claude-sonnet-4-6` is older; newer Sonnet models exist — owner choice.~~ — fixed 2026-12-04.
- ~~`@supabase/supabase-js` is now unused by code (kept in `package.json` in case it's wanted later).~~ — fixed 2026-12-04.
- ~~`vitest` / `@types/*` live in `dependencies` rather than `devDependencies`.~~ — fixed 2026-12-04.
- ~~README still mentions "Claude 3.5 Sonnet" and IVFFlat~~ — rewritten 2026-12-04.
