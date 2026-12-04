# DocuMind — Architecture

> Living document. Update it whenever structure, data flow, or a key decision changes.
> Last updated: 2026-12-04

## 1. What it is

A RAG ("chat with your document") web app. A user signs in and uploads a PDF, DOCX, or TXT file.
The file is stored, and in the background the server does the following:

1. Extracts the text, falling back to OCR for scanned PDFs.
2. Chunks the text.
3. Embeds the chunks with Voyage.
4. Stores the vectors in Postgres (pgvector) along with a generated full-text `tsvector`.

The user then chats with **one document at a time**, with multiple conversations per document. For
each question:

1. If it's a follow-up, it's rewritten into a standalone query.
2. Retrieval runs as a hybrid search (vector + keyword, RRF) and the results are reranked.
3. An LLM on OpenRouter streams an answer that cites chunks as `[1]`, `[2]`.
4. The UI renders those as citation pills that link to the original file page.

## 2. Stack

| Concern | Tech | Where |
|---|---|---|
| Framework | Next.js **16.5**, App Router, React 19, TS strict, `"type": "module"` | `app/` |
| Styling | Tailwind v4 (`@config` → `tailwind.config.ts`). Custom colors `ink`, `paper`, `marker`, `rule`, `muted`. `.markdown-body` styles for answers | `app/globals.css` |
| Auth | Clerk (`@clerk/nextjs` v7). Per-page/route checks; `proxy.ts` only runs `clerkMiddleware()` | `proxy.ts`, `lib/auth.ts` |
| DB | Postgres + pgvector via a `pg` Pool (Supabase pooler) | `lib/db.ts`, `db/` |
| File storage | Supabase Storage, **private** bucket `documents`, via `@supabase/storage-js`. Signed URLs | `lib/storage.ts` |
| Embeddings + rerank | Voyage AI `voyage-3` (1024-dim) and `rerank-2`, REST with retry | `lib/embeddings.ts` |
| LLM | **OpenRouter** chat completions (REST + SSE). Default `anthropic/claude-sonnet-5.5`, fast model `anthropic/claude-haiku-5.5`, fallback `google/gemini-3.8-flash` | `lib/llm.ts` |
| Tests | Vitest: `lib/**/*.test.ts` and `app/**/*.test.ts` (offline); `eval/*.eval.ts` (live) | `vitest*.config.ts` |
| CI | GitHub Actions: tsc, lint, test, audit, build | `.github/workflows/ci.yml` |

Next 16 notes: middleware is **`proxy.ts`**. Route `params` are a `Promise`. `after()` runs work
after the response is sent. The bundled docs moved to `node_modules/next/dist/docs/app/...`.

## 3. Directory map

```
app/
  layout.tsx, page.tsx            Root layout (fonts, <ClerkProvider>), public landing page
  dashboard/page.tsx              auth() → redirectToSignIn; renders <DashboardClient/>
  documents/[id]/page.tsx         auth() + requireDbUser, owner check, "not ready" state → <ChatPanel/>
  api/documents/route.ts          GET list · POST upload → 202, indexing in after()
  api/documents/[id]/route.ts     GET one · DELETE (storage best-effort, then DB cascade)
  api/documents/[id]/reprocess    POST: atomically re-queue error|ready doc, re-index from stored file
  api/documents/[id]/file         GET: 302 to a signed URL (#page=N)
  api/documents/[id]/chats        GET: user's chats for the document
  api/chat/route.ts (+ .test.ts)  GET history (latest or ?chatId) · POST question → SSE
  api/health/route.ts             DB + storage reachability, key presence (booleans only)
components/
  DashboardClient.tsx   List, poll every 3s while queued/processing, search + filters, stats
  UploadDropzone.tsx    Multi-file, XHR upload with real % progress
  DocumentCard.tsx      Status badge, Retry on error, delete confirm
  ChatPanel.tsx         Chat picker + New chat, SSE reader, Markdown (react-markdown + GFM), Stop, export
  CitationTag.tsx       "[n] page N" pill → excerpt popover + "Open original at page N"
lib/
  auth.ts           requireDbUser(): Clerk userId → users row (upsert); AuthError
  api.ts            handleApiError (AuthError→401, UserFacingError→status, else generic 500); isUuid
  http.ts           UserFacingError, publicErrorMessage, fetchWithRetry (429/5xx backoff, Retry-After)
  db.ts             Pool singleton, URL fixes, SSL (verified if DATABASE_SSL_CA), friendly errors
  text-extract.ts   extension/MIME allow-list, hasValidSignature (magic bytes), extractText
  chunking.ts       ~500 "tokens" (4 chars), 50 overlap, natural breaks, per page when known
  embeddings.ts     embedTexts / embedQuery / rerank (Voyage), toVectorLiteral
  retrieval.ts      HYBRID_SEARCH_SQL (vector ∪ FTS, RRF k=60) → rerank → top-k
  llm.ts            OpenRouter: streamGroundedAnswer, rewriteQuery, transcribePdf (OCR), parseCitations
  process-document.ts  Idempotent ingestion; never throws; error_message is user-safe
  limits.ts         Daily per-user quotas (CHAT_DAILY_LIMIT, UPLOAD_DAILY_LIMIT)
  sse.ts            Browser SSE event parser (used by ChatPanel)
  storage.ts        upload (returns path) / download / signed URL / delete / reachability
db/
  schema.sql        Fresh-install DDL
  migrations/       001 retrieval indexes · 002 hybrid search (tsvector + GIN)
scripts/migrate.mjs Applies pending migrations, tracked in schema_migrations
eval/               golden.json + fixtures + retrieval.eval.ts (npm run eval)
proxy.ts            clerkMiddleware() (session only)
```

## 4. Data model (`db/schema.sql`)

```
users(id, clerk_user_id UNIQUE, email)
  └─< documents(id, user_id, filename, file_url = storage path, status queued|processing|ready|error,
  │             page_count, error_message)
        ├─< document_chunks(id, document_id, content, embedding VECTOR(1024), chunk_index, page_number,
        │                   content_tsv tsvector GENERATED)
        └─< chats(id, user_id, document_id, title)
              └─< messages(id, chat_id, role user|assistant, content, citations JSONB[{ref,chunk_id,page_number,excerpt}])
schema_migrations(name, applied_at)
```

- All foreign keys are `ON DELETE CASCADE`.
- Indexes: btree `document_chunks(document_id)`, GIN `content_tsv`, plus lookup indexes on
  documents, chats, and messages.
- There is no global ANN index: retrieval is per document, so exact search is fast and has perfect
  recall.

## 5. Request flows

### Upload (`POST /api/documents`)
1. `requireDbUser()` checks the session, then the upload quota is checked (429 when exceeded).
2. Validation (400/413 on failure):
   - size: non-empty, at most 25MB
   - extension and MIME type allowed
   - magic bytes match the extension
3. Store the file at `userId/docId/safeName` and insert the row as `queued`. Return **202** with the row.
4. `after()` runs `processDocument`:
   - Set `processing` and clear any old chunks.
   - Extract text. A PDF with no text layer goes to OCR if it's ≤10MB and ≤12 pages.
   - Chunk, then embed in batches of 32, inserting each batch with one multi-row INSERT.
   - Set `ready`, or on failure delete the partial chunks and set `error` with a user-safe message.
5. The dashboard polls until the status is `ready` or `error`. **Retry** calls `/reprocess`.

### Chat (`POST /api/chat`, JSON `{documentId, message, chatId?}`)
1. Auth, then input validation (UUID check, message ≤4000 chars), the question quota, and a check
   that the document is owned and `ready`.
2. A `chatId` must belong to the user and the document (404 otherwise). The last 6 messages are loaded
   as history.
3. `rewriteQuery` (fast model) turns a follow-up into a standalone query. It's skipped when there's
   no history and falls back to the original question on any error.
4. `retrieveChunks`: hybrid search, then rerank, keeping the top 5. Zero results return 422.
5. The SSE stream sends `token {text}` events, then `done {chatId, citations}` or `error {message}`.
   - When the answer completes (or the user stops it), the chat is created if needed, and the
     **user and assistant messages are inserted in one statement**.
   - A failed generation saves nothing.
   - Client disconnect or **Stop** aborts the upstream OpenRouter request through an
     `AbortController`. A partial answer is saved, marked "(stopped)".

### History (`GET /api/chat?documentId=…[&chatId=…]`) and chats (`GET /api/documents/[id]/chats`)
History returns the latest chat or the requested one (if owned). The chats endpoint feeds the
chat picker in ChatPanel.

## 6. Security model
- Every API handler calls `requireDbUser()` and scopes SQL by `user_id`. Pages call `auth()` /
  `requireDbUser()` themselves; this is the resource-based pattern, since route matchers are deprecated.
- Malformed IDs return 404/400 instead of reaching Postgres.
- Errors: only `UserFacingError` messages reach clients (and `documents.error_message`). Everything
  else is logged server-side and replaced with a generic message.
- Storage: the bucket is **private**, and the service-role key stays server-side. Files are served
  only through `/api/documents/[id]/file` (ownership check, then a 10-minute signed URL).
- Cost control: per-user daily quotas, retries bounded to 3, upstream calls aborted on disconnect,
  question length capped, and OCR size/page caps.
- Prompt injection: the system prompt tells the model to treat excerpts as untrusted content.
- DB TLS: verified when `DATABASE_SSL_CA` is set; otherwise encrypted but unverified.

## 7. Environment variables
See `.env.example`.
- **Required:** `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `DATABASE_URL`, `SUPABASE_URL`,
  `SUPABASE_SERVICE_ROLE_KEY`, `VOYAGE_API_KEY`, `OPENROUTER_API_KEY` (or `OPEN_ROUTER_API_KEY`).
- **Optional:** `OPENROUTER_MODEL`, `OPENROUTER_FAST_MODEL`, `OPENROUTER_FALLBACK_MODEL`,
  `VOYAGE_RERANK=off`, `CHAT_DAILY_LIMIT`, `UPLOAD_DAILY_LIMIT`, `DATABASE_SSL_CA`, `APP_URL`.

## 8. Known limits / trade-offs
- `after()` is best-effort: if the server restarts mid-index, the doc stays `processing`. Use
  **Retry**. On serverless with long PDFs, move to a durable queue (Inngest, Trigger.dev, pgmq).
- Token counts are approximated as 4 chars per token.
- Chat covers one document at a time. Multi-document chat would need a user-scoped ANN index.
- Citations come from parsing `[n]` in the answer text, not from provider-native citations
  (OpenRouter has no portable equivalent).
- DOCX files have no page numbers, so their citations show "source".
- OCR caps: 10MB and 12 pages. Needs OpenRouter credit (file inputs require at least $0.50 balance).
