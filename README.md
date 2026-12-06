# DocuMind — chat with your documents, with citations

DocuMind is a retrieval-augmented generation (RAG) web app. Upload a PDF, DOCX, or TXT file and
ask questions about it in a streaming chat. Every answer is grounded in the document's own text
and cites the passages it used. Click a citation and the reader scrolls to the highlighted passage.

- **Welcome page** at `/` and an **interactive demo** at `/demo` (scripted, no account, no AI calls).
- **App** (signed in): a sidebar with Home, Ask all documents, Recent chats and your **workspaces**,
  a ⌘K command palette, and a split reader + chat view for each document.

## Features

- **Grounded answers with citations:** the model answers only from retrieved excerpts and cites them
  as `[1]`, `[2]`. Citation pills show the excerpt and link to the original file at that page.
- **Hybrid retrieval:** vector search (Voyage `voyage-3`, pgvector) and Postgres full-text search are
  merged with reciprocal rank fusion, then reranked with Voyage `rerank-2`.
- **Conversation memory:** follow-up questions get the recent conversation as context, and are
  rewritten into standalone search queries before retrieval.
- **Runs on free models:** by default it uses OpenRouter's free NVIDIA Nemotron models: Ultra 550B for
  answers, Super-VL for rewrites, summaries and OCR, and Lightning as fallback. Any OpenRouter model can
  be set instead.
- **Workspaces:** group documents (each lives in exactly one; "General" is the default) and ask one
  question across a whole workspace.
- **Library chat:** ask one question across all of your documents. Citations name the document.
- **Document overviews:** each upload gets a short summary and four suggested questions.
- **Citation locators:** PDF citations show the page. DOCX citations show the heading section.
- **Background ingestion:** uploads return immediately and indexing runs after the response. The
  dashboard shows status live, and failed documents have a **Retry** button.
- **OCR fallback:** scanned PDFs with no text layer are rendered to images locally and transcribed by
  a vision model. This works on the free tier.
- **Chat UX:** multiple conversations per document, Markdown rendering (lists, tables, code), a stop
  button, copy, and Markdown export with sources.
- **Safety:**
  - per-user ownership checks on every API route
  - private storage bucket with short-lived signed URLs
  - per-user daily quotas
  - upload size, type, and file-signature checks
  - internal error details never reach the client

## Stack

| Layer | Technology |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Auth | Clerk |
| Database | Postgres + pgvector (Supabase) |
| File storage | Supabase Storage (private bucket `documents`) |
| Embeddings and rerank | Voyage AI (`voyage-3`, `rerank-2`) |
| LLM | OpenRouter (default free `nvidia/nemotron-3-ultra-550b-a55b:free`) |
| Tests | Vitest unit and route tests; live evals; Playwright e2e (Clerk testing tokens) |

## How it works

```
Upload  → validate (size/type/magic bytes) → Storage → documents row (queued) → 202
        → after(): extract text (pdf-parse / mammoth sections / OCR of rendered pages)
          → chunk (~500 tokens, per page or section) → Voyage embeddings → document_chunks
          → status ready → summary + suggested questions

Ask     → (referential follow-up?) rewrite to standalone query with recent history
        → hybrid search in one document or the whole library (vector ∪ full-text, RRF) → rerank → top 5–6
        → OpenRouter stream (system rules + history + numbered excerpts) → SSE to browser
        → question + answer + citations saved together when the answer completes
```

See `ARCHITECTURE.md` for the data model, request flows, and security model.

## Getting started

Prerequisites: Node.js 22+, a Postgres database with pgvector (e.g. Supabase), and accounts for
Clerk, Voyage AI, and OpenRouter.

```bash
npm install
cp .env.example .env.local      # fill in the values
psql "$DATABASE_URL" -f db/schema.sql   # fresh database only
npm run db:migrate              # applies db/migrations/* once each
npm run dev                     # http://localhost:3000
```

Create a **private** storage bucket named `documents` in Supabase.

> **Rate limits:**
> - **OpenRouter free models:** 20 requests per minute and 50 per day (1,000 per day after $10 of
>   credit). A question uses 1 request, or 2 when a follow-up needs rewriting. An upload uses 1 for
>   the summary, plus 1 per 4 scanned pages. `/api/health` shows how many requests are left today.
> - **Voyage without a payment method:** 3 requests per minute. A question uses 2 (embed plus
>   rerank). Set `VOYAGE_RERANK=off` to use 1.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` / `npm start` | Production build / serve |
| `npm test` | Unit and route tests (no network) |
| `npm run lint`, `npx tsc --noEmit` | Lint and type-check |
| `npm run db:migrate` | Apply pending SQL migrations (tracked in `schema_migrations`) |
| `npm run eval` | Live evals: retrieval hit rate on `eval/golden.json`, plus a features check (DOCX sections, OCR, summaries, library chat). Set `EVAL_LLM=1` to also test answers, and `EVAL_PACE_MS=45000` on Voyage's free tier |
| `npm run test:e2e` | Playwright end-to-end against a running app: sign in, upload, cited answer, follow-up, history, delete. Needs Clerk **development** keys. `E2E_PACE_MS` paces Voyage |

Health check: `GET /api/health` returns booleans for database, storage, and configured keys.

## Project docs

- `ARCHITECTURE.md`: structure, data model, flows, security.
- `DEPLOY.md`: Vercel or Node hosting, and a production checklist.
- `ROADMAP.md`: gap analysis and status.
- `ISSUES_RESOLVED.md`: bug and fix log.
- `PROJECT_MEMORY.md`: current state and next steps.
