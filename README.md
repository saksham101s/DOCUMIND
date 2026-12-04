# DocuMind — chat with your documents, with citations

DocuMind is a retrieval-augmented generation (RAG) web app. Upload a PDF, DOCX, or TXT file and
ask questions about it in a streaming chat. Every answer is grounded in the document's own text
and cites the passages it used. Click a citation to read the excerpt or open the original file at
that page.

## Features

- **Grounded answers with citations:** the model answers only from retrieved excerpts and cites them
  as `[1]`, `[2]`. Citation pills show the excerpt and link to the original file at that page.
- **Hybrid retrieval:** vector search (Voyage `voyage-3`, pgvector) and Postgres full-text search are
  merged with reciprocal rank fusion, then reranked with Voyage `rerank-2`.
- **Conversation memory:** follow-up questions get the recent conversation as context, and are
  rewritten into standalone search queries before retrieval.
- **LLM via OpenRouter:** the default model is `anthropic/claude-sonnet-5.5`, with automatic fallback
  to `google/gemini-3.8-flash`. Both models are configurable.
- **Background ingestion:** uploads return immediately and indexing runs after the response. The
  dashboard shows status live, and failed documents have a **Retry** button.
- **OCR fallback:** scanned PDFs with no text layer are transcribed by a vision-capable model.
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
| LLM | OpenRouter (default `anthropic/claude-sonnet-5.5`) |
| Tests | Vitest: unit and route tests, plus a live retrieval eval |

## How it works

```
Upload  → validate (size/type/magic bytes) → Storage → documents row (queued) → 202
        → after(): extract text (pdf-parse / mammoth / OCR fallback) → chunk (~500 tokens, per page)
          → Voyage embeddings → document_chunks (+ generated tsvector) → status ready

Ask     → (follow-up?) rewrite to standalone query with recent history
        → hybrid search (vector top-20 ∪ full-text top-20, RRF) → Voyage rerank → top 5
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

> **Rate limits:** a Voyage account without a payment method is limited to 3 requests per minute.
> Each question uses 2 requests: embed plus rerank. Set `VOYAGE_RERANK=off` to use 1. OpenRouter
> needs a credit balance; file inputs (OCR) need at least $0.50.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` / `npm start` | Production build / serve |
| `npm test` | Unit and route tests (no network) |
| `npm run lint`, `npx tsc --noEmit` | Lint and type-check |
| `npm run db:migrate` | Apply pending SQL migrations (tracked in `schema_migrations`) |
| `npm run eval` | Live retrieval eval on `eval/golden.json`. Set `EVAL_LLM=1` to also test answers, and `EVAL_PACE_MS=45000` on Voyage's free tier |

Health check: `GET /api/health` returns booleans for database, storage, and configured keys.

## Project docs

- `ARCHITECTURE.md`: structure, data model, flows, security.
- `ROADMAP.md`: gap analysis and status.
- `ISSUES_RESOLVED.md`: bug and fix log.
- `PROJECT_MEMORY.md`: current state and next steps.
