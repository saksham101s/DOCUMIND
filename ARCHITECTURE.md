# DocuMind — Architecture

> Living document. Update it whenever structure, data flow, or a key decision changes.
> Last updated: 2026-12-06

## 1. What it is

A RAG ("chat with your document") web app. A user signs in and uploads a PDF, DOCX, or TXT file.
The file is stored, and in the background the server does the following:

1. Extracts the text, falling back to OCR for scanned PDFs.
2. Chunks the text.
3. Embeds the chunks with Voyage.
4. Stores the vectors in Postgres (pgvector) along with a generated full-text `tsvector`.

Documents live in **workspaces** (exactly one each; every user has a default "General"). The user
asks questions in one of three scopes: a single document (in a split reader view), a whole workspace,
or the whole library. Each scope keeps multiple conversations. For each question:

1. If it's a follow-up, it's rewritten into a standalone query.
2. Retrieval runs as a hybrid search (vector + keyword, RRF) and the results are reranked.
3. An LLM on OpenRouter streams an answer that cites chunks as `[1]`, `[2]`.
4. The UI renders those as numbered chips; clicking one scrolls the reader to the highlighted passage.

Public pages: the welcome page `/` and a scripted, account-free product demo `/demo` (no AI calls).

## 2. Stack

| Concern | Tech | Where |
|---|---|---|
| Framework | Next.js **16.5**, App Router, React 19, TS strict, `"type": "module"` | `app/` |
| Styling | Tailwind v4, tokens in `@theme` (no config file): refined dark, monochrome accent — `bg`, `surface(-2/-3)`, `line(-soft)`, `fg(-2/-3)`, `accent`, `ok/warn/bad`, `ws-*` dots. Inter + JetBrains Mono. Motion keyframes (enter, fade, pop, shimmer, caret, cite-flash), all off under reduced motion | `app/globals.css` |
| Auth | Clerk (`@clerk/nextjs` v7). Per-page/route checks; `proxy.ts` only runs `clerkMiddleware()` | `proxy.ts`, `lib/auth.ts` |
| DB | Postgres + pgvector via a `pg` Pool (Supabase pooler) | `lib/db.ts`, `db/` |
| File storage | Supabase Storage, **private** bucket `documents`, via `@supabase/storage-js`. Signed URLs | `lib/storage.ts` |
| Embeddings + rerank | Voyage AI `voyage-3` (1024-dim) and `rerank-2`, REST with retry | `lib/embeddings.ts` |
| LLM | **OpenRouter** chat completions (REST + SSE). Free NVIDIA defaults: chat `nvidia/nemotron-3-ultra-550b-a55b:free`, fast and vision `nvidia/nemotron-3.5-super-vl:free`, fallback `nvidia/nemotron-3.5-lightning:free`. Reasoning off | `lib/llm.ts` |
| Logging | JSON lines (`ts`, `level`, `event`, fields), `LOG_LEVEL` | `lib/log.ts` |
| E2E | Playwright + `@clerk/testing` (testing token, ticket sign-in, dev instance) | `e2e/`, `playwright.config.ts` |
| Tests | Vitest: `lib/**/*.test.ts` and `app/**/*.test.ts` (offline); `eval/*.eval.ts` (live) | `vitest*.config.ts` |
| CI | GitHub Actions: tsc, lint, test, audit, build | `.github/workflows/ci.yml` |

Next 16 notes: middleware is **`proxy.ts`**. Route `params` are a `Promise`. `after()` runs work
after the response is sent. The bundled docs moved to `node_modules/next/dist/docs/app/...`.

## 3. Directory map

```
app/
  layout.tsx, page.tsx            Root layout (fonts, <ClerkProvider> appearance), public welcome page
  demo/page.tsx                   Public scripted demo → components/demo/DemoExperience (5 steps)
  (app)/layout.tsx                Signed-in shell: requirePageUser → <AppShell> (sidebar, ⌘K palette)
  (app)/template.tsx              Per-page enter animation
  (app)/dashboard                 Home: greeting, ask box, get-started checklist, recent documents + chats
  (app)/workspaces/[id]           Workspace: documents/chats tabs, upload, rename/recolour/delete
  (app)/workspaces/[id]/chat      Workspace-scoped chat
  (app)/documents/[id]            Reader (document text rebuilt from chunks) + document chat, split view
  (app)/chat                      Library chat (all ready documents)
  (app)/chats, settings, help     Recent chats (grouped by day), usage + account, FAQ + shortcuts
  api/workspaces(/[id])           GET list · POST create (409 dup) · PATCH rename/colour · DELETE (docs → General)
  api/documents/route.ts          GET list (?workspaceId) · POST upload (form workspaceId) → 202, indexing in after()
  api/documents/[id]/route.ts     GET one · PATCH {workspaceId} move · DELETE (storage best-effort, then DB cascade)
  api/documents/[id]/reprocess    POST: atomically re-queue error|ready doc, re-index from stored file
  api/documents/[id]/file         GET: 302 to a signed URL (#page=N)
  api/chats/route.ts              GET: chats for a scope, or ?all=1 recent chats across scopes
  api/chats/[id]/route.ts         DELETE an owned chat
  api/chat/route.ts (+ .test.ts)  GET history · POST question → SSE; scope = documentId | workspaceId | neither
  api/health/route.ts             DB + storage reachability, key presence (booleans only)
components/
  app/          AppShell, CommandPalette, NewWorkspaceDialog, PageHeader, AskBox, HomeView, WorkspaceView,
                DocumentReader, RecentChatsList, AccountPanel, useDocuments (polls while pending)
  ui/           icons, Logo, buttonClass, Dialog, Menu, Kbd, StatusBadge, WorkspaceDot
  marketing/    SiteNav, Reveal (scroll reveal), HeroPreview (animated product preview)
  demo/         demo-data (scripted answers), DemoChat (simulated streaming), DemoExperience
  ChatPanel.tsx         Scope-aware chat: conversation picker, SSE reader, Markdown, citation chips → reader, Stop, export
  DocumentTable.tsx     Rows with status, actions menu (open, download, re-index, move, delete)
  UploadDropzone.tsx    Multi-file XHR upload with progress; ref.open(); uploads into a workspace
lib/
  auth.ts           requireDbUser(): Clerk userId → users row (upsert); AuthError
  api.ts            handleApiError (AuthError→401, UserFacingError→status, else generic 500); isUuid
  http.ts           UserFacingError, publicErrorMessage, fetchWithRetry (429/5xx backoff, Retry-After)
  db.ts             Pool singleton, URL fixes, SSL (verified if DATABASE_SSL_CA), friendly errors
  text-extract.ts   extension/MIME allow-list, hasValidSignature (magic bytes), extractText
  chunking.ts       ~500 "tokens" (4 chars), 50 overlap, natural breaks, per page when known
  embeddings.ts     embedTexts / embedQuery / rerank (Voyage), toVectorLiteral
  workspaces.ts     ensureDefaultWorkspace, ownedWorkspace, listWorkspaces (counts), name/colour cleaning
  chat-scope.ts     parseChatScope, scopeColumns, searchScopeFor, scopeAvailable
  recent-chats.ts   recentChats across scopes + chatLink (href/label per scope)
  reader.ts         buildReaderBlocks: chunks → page/section blocks, overlap stripped
  page-auth.ts      requirePageUser for server pages; local-flag.ts: localStorage flags via useSyncExternalStore
  retrieval.ts      hybridSearchSql(scope: {documentId}|{workspaceId}|{userId}) (vector ∪ FTS, RRF k=60) → rerank → top-k
  llm.ts            OpenRouter: streamGroundedAnswer, rewriteQuery (+needsRewrite), transcribePdf (render → vision OCR),
                    summarizeDocument, freeQuota, rateLimitMessage, parseCitations
  log.ts            Structured JSON logger
  process-document.ts  Idempotent ingestion; never throws; error_message is user-safe
  limits.ts         Daily per-user quotas (CHAT_DAILY_LIMIT, UPLOAD_DAILY_LIMIT)
  sse.ts            Browser SSE event parser (used by ChatPanel)
  storage.ts        upload (returns path) / download / signed URL / delete / reachability
db/
  schema.sql        Fresh-install DDL
  migrations/       001 retrieval indexes · 002 hybrid search (tsvector + GIN) · 003 summaries + sections · 004 workspaces
scripts/migrate.mjs Applies pending migrations, tracked in schema_migrations
eval/               golden.json, fixtures, retrieval.eval.ts, features.eval.ts (npm run eval)
e2e/                Playwright specs + Clerk global setup / DB teardown (npm run test:e2e)
proxy.ts            clerkMiddleware() (session only)
```

## 4. Data model (`db/schema.sql`)

```
users(id, clerk_user_id UNIQUE, email)
  ├─< workspaces(id, user_id, name, color, is_default; one default per user via partial unique index)
  └─< documents(id, user_id, workspace_id → workspaces ON DELETE SET NULL, filename, file_url = storage path, status queued|processing|ready|error,
  │             page_count, error_message, summary, suggested_questions JSONB)
        ├─< document_chunks(id, document_id, content, embedding VECTOR(1024), chunk_index, page_number,
        │                   section, content_tsv tsvector GENERATED)
        └─< chats(id, user_id, document_id, workspace_id (CASCADE), title)
              -- scope: document_id set = document · workspace_id set = workspace · both NULL = library
              └─< messages(id, chat_id, role user|assistant, content,
                           citations JSONB[{ref,chunk_id,page_number,section?,document_id?,filename?,excerpt}])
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
   - Extract text. DOCX headings (h1–h3) become sections.
   - A PDF with no text layer goes to OCR if it's ≤10MB and ≤20 pages. Pages are rendered to PNG
     locally and sent to the vision model, 4 pages per request.
   - Chunk per page or section, then embed in batches of 32, inserting each batch with one
     multi-row INSERT.
   - Set `ready`, or on failure delete the partial chunks and set `error` with a user-safe message.
   - When ready, one fast-model request writes `summary` and `suggested_questions`. This is
     best-effort; `DOCUMENT_SUMMARIES=off` skips it.
5. The dashboard polls until the status is `ready` or `error`. **Retry** calls `/reprocess`.

### Chat (`POST /api/chat`, JSON `{documentId?, workspaceId?, message, chatId?}`; neither id = library chat)
1. Auth, then input validation (UUID check, message ≤4000 chars), the question quota, and a check
   that the document is owned and `ready`.
2. A `chatId` must belong to the user and the document (404 otherwise). The last 6 messages are loaded
   as history.
3. `rewriteQuery` (fast model) turns a follow-up into a standalone query. It only runs when
   `needsRewrite` sees a short or referential follow-up, to save free-tier requests, and falls back
   to the original question on any error.
4. `retrieveChunks`: hybrid search, then rerank, keeping the top 5. Workspace and library chat search
   the workspace's (or all of the user's) ready documents and keep the top 6, and the excerpts and citations name their document.
   Zero results return 422.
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
- Citations come from parsing `[n]` in the answer text, not from provider-native citations
  (OpenRouter has no portable equivalent).
- DOCX files have no page numbers, so their citations show "source".
- OCR caps: 10MB and 20 pages; it costs 1 LLM request per 4 pages.
- Free models cap requests at 20 per minute and 50 per day (1,000 after $10 of credit). Daily-cap 429s
  aren't retried, and users see when the quota resets (00:00 UTC).
- Library chat runs an exact scan over all of the user's chunks. That's fine for hundreds of documents;
  beyond that, add an HNSW index with a user filter.
