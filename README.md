<div align="center">

# DocuMind

**Answers from your documents, with the page to prove it.**

[![CI](https://github.com/saksham101s/DOCUMIND/actions/workflows/ci.yml/badge.svg)](https://github.com/saksham101s/DOCUMIND/actions/workflows/ci.yml)
![License](https://img.shields.io/badge/license-MIT-C2410C)
![Tests](https://img.shields.io/badge/unit%20tests-68-1F7A5C)
![Next.js](https://img.shields.io/badge/Next.js-16-1A1D23)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-1A1D23)
![pgvector](https://img.shields.io/badge/pgvector-hybrid%20search-1A1D23)

[**Live site**](https://documind-chi-peach.vercel.app) · [**Try the demo**](https://documind-chi-peach.vercel.app/demo) (no sign-in) · [How an answer is made](#how-an-answer-is-made) · [Does it work?](#does-it-work) · [Self-hosting](#running-it-yourself)

<img src="./docs/images/demo.gif" width="720" alt="The DocuMind demo: two files are uploaded into an Onboarding workspace, a question about paid leave gets a cited answer, clicking citation 1 scrolls the PDF to the highlighted passage, and a question across the whole workspace cites both files" />

<sub>The <a href="https://documind-chi-peach.vercel.app/demo">live demo</a>: upload, ask, click a citation to jump to the passage, then ask across a whole workspace. Scripted, so it needs no account and no API keys.</sub>

</div>

---

## Why

Most "chat with your PDF" apps give you an answer and ask you to trust it. If
you have to open the document anyway to check, the chat didn't save you much.

DocuMind answers only from what you uploaded, and every claim carries a
numbered citation. Click it and the reader scrolls to the exact passage and
highlights it: the page for a PDF, the heading section for a Word file. Group
files into workspaces and ask one question across all of them; each fact names
the file it came from.

## How an answer is made

```mermaid
flowchart LR
  U["Upload<br/>PDF · DOCX · TXT"] -->|"size, type,<br/>magic bytes"| S[("Private storage")]
  U -->|"202, then after()"| X["Extract<br/>pdf-parse · mammoth · OCR"]
  X --> CH["Chunk<br/>~500 tokens per page / section"]
  CH --> E["Voyage embeddings"]
  E --> DB[("Postgres + pgvector<br/>+ full-text index")]
  Q["Question"] --> RW["Rewrite follow-up<br/>into a standalone query"]
  RW --> H["Hybrid search<br/>vector ∪ full-text, RRF"]
  DB --> H
  H --> RR["Voyage rerank<br/>top 5–6"]
  RR --> L["LLM via OpenRouter<br/>numbered excerpts"]
  L -->|"SSE"| A["Answer with<br/>numbered citations"]
```

1. **Upload** — the file is checked (size, type and file signature), stored in a
   private bucket, and the request returns `202` straight away. Indexing runs
   after the response, and the dashboard shows its status live.
2. **Extract** — text comes from `pdf-parse` per page or `mammoth` per heading
   section. A scanned PDF with no text layer is rendered to images locally and
   transcribed by a vision model, which works on the free tier.
3. **Index** — about 500-token chunks that keep their page or section, embedded
   with Voyage `voyage-3` into pgvector next to a Postgres full-text index. Each
   upload also gets a short summary and four suggested questions.
4. **Rewrite** — a follow-up like "and for part-timers?" is turned into a
   standalone search query using the recent conversation. Only follow-ups that
   need it are rewritten, to save requests.
5. **Retrieve** — vector and full-text results are merged with reciprocal rank
   fusion, then reranked with Voyage `rerank-2`. The scope is one document, one
   workspace, or the whole library.
6. **Answer** — the model gets numbered excerpts it is told to treat as untrusted
   text, must cite them as `[1]`, `[2]`, and streams back over SSE. The question,
   answer and citations are saved together only when the answer completes.

Data model, request flows and security model: [ARCHITECTURE.md](./ARCHITECTURE.md).

## Does it work?

There are two kinds of checks.

**Offline, on every push (CI).** 68 unit and route tests with no network:
chunking, text extraction (including a scanned PDF and a DOCX with sections),
retrieval fusion, the chat and workspace routes, citation parsing and the LLM
client. CI also runs the type-check, lint, `npm audit` and a production build.

**Live, against the real services.** `npm run eval` uploads a fixture handbook
and asks 12 golden questions, each with the exact phrase the retrieved chunks
must contain ("27 days of paid annual leave", "SEC-7781", "180 euros per
night"…), then reports the hit rate in the top 3 and fails below a minimum. A
features eval checks DOCX section citations, OCR on a scanned memo, summaries
and library chat; `EVAL_LLM=1` also checks that answers cite their sources. A
Playwright suite signs in through Clerk's testing tokens and runs the whole
flow: upload, cited answer, follow-up, history, delete.

The exact-phrase cases are there on purpose: codes and numbers are what pure
vector search missed, and the reason full-text search was added to the hybrid.

## Screenshots

<img src="./docs/images/source.png" alt="Split view: the PDF reader on the left with the leave-policy passage on page 2 highlighted, and on the right the answer about 27 days of paid leave with citation 1 and the source card for page 2" />

<sub>Click a citation and the reader scrolls to the passage and highlights it.</sub>

<img src="./docs/images/workspace.png" alt="Asking across the Onboarding workspace: a bulleted first-week checklist where each point cites either the IT onboarding checklist's First week section or the handbook's page 3" />

<sub>One question across a workspace. Sources name the file and the page or section.</sub>

<img src="./docs/images/landing.png" alt="The DocuMind welcome page: Answers from your documents. With the page to prove it." />

## Features

- **Citations you can check** — numbered pills show the excerpt and jump the reader to the highlighted passage; PDF citations give the page, DOCX citations the heading section
- **Hybrid retrieval** — pgvector + Postgres full-text, fused with RRF, reranked with Voyage
- **Workspaces and library chat** — ask one document, one workspace, or everything you've uploaded
- **Conversation memory** — follow-ups are rewritten into standalone queries before retrieval
- **Document overviews** — a summary and four suggested questions per upload
- **OCR fallback** — scanned PDFs are rendered locally and read by a vision model
- **Background ingestion** — uploads return at once; live status and a **Retry** button for failures
- **Chat UX** — several conversations per document, Markdown (tables, code), stop, copy, export with sources, ⌘K palette
- **Runs on free models** — free NVIDIA Nemotron models through OpenRouter by default; any OpenRouter model by one setting
- **A demo that always works** — `/demo` is scripted, so it needs no account and spends no quota

## Engineering notes

Things that took more than one attempt:

- **Pure vector search missed exact terms.** Questions that hinge on a code
  or a number could come back with the wrong chunks. Adding Postgres full-text
  search and fusing the two with RRF fixed it; the golden set keeps cases like
  `SEC-7781` and "firmware version 9.3" so it stays fixed.
- **An ANN index that lost results.** An IVFFlat index built on an empty table
  had bad centroids, and filtering by document after the ANN scan dropped
  rows. Retrieval is per document or per user, so an exact scan over a btree
  on `document_id` is fast and has perfect recall.
- **Citation pages off by one.** Blank PDF pages were filtered out, shifting
  every later page number. Blank pages are now kept as empty strings, with a
  regression test.
- **Free tiers are an architecture problem.** OpenRouter's free models allow 50
  requests a day and Voyage's free tier 3 a minute. Only referential follow-ups
  are rewritten, daily-cap 429s are not retried, `/api/health` shows the
  requests left, and OCR uses rendered images because file inputs need a paid
  balance.
- **No orphan chats.** Retrieval runs before a chat is created, and the
  question and answer are saved together only when the stream completes.
- **Security.** Every API route checks ownership (an early version let one
  user read another's chat by ID). Files live in a private bucket and are served
  through 10-minute signed URLs, and only `UserFacingError` messages reach the
  client.

## Tech stack

| Layer | Technology |
| --- | --- |
| App | Next.js 16 (App Router, `after()`), React 19, TypeScript, Tailwind CSS 4 |
| Auth | Clerk |
| Database | Supabase Postgres + pgvector, Postgres full-text search |
| Storage | Supabase Storage (private bucket, signed URLs) |
| Retrieval | Voyage `voyage-3` embeddings, `rerank-2`, reciprocal rank fusion |
| LLM | OpenRouter (default: free NVIDIA Nemotron models), streamed over SSE |
| Extraction | `pdf-parse`, `mammoth`, local page rendering + vision model for OCR |
| Tests | Vitest unit and route tests, live evals, Playwright e2e |

## Running it yourself

```bash
npm install
cp .env.example .env.local              # fill in the values
psql "$DATABASE_URL" -f db/schema.sql   # fresh database only
npm run db:migrate                      # applies db/migrations/* once each
npm run dev                             # http://localhost:3000 (demo at /demo)
```

You need Node.js 22+, a Postgres database with pgvector (Supabase works), a
**private** Supabase storage bucket named `documents`, and keys for Clerk,
Voyage AI and OpenRouter. Hosting notes are in [DEPLOY.md](./DEPLOY.md).

<details>
<summary><b>Free-tier limits</b></summary>

- **OpenRouter free models:** 20 requests a minute and 50 a day (1,000 a day after $10 of credit). A question uses 1 request, or 2 when a follow-up needs rewriting. An upload uses 1 for the summary, plus 1 per 4 scanned pages. `/api/health` shows how many are left today.
- **Voyage without a payment method:** 3 requests a minute. A question uses 2 (embed and rerank); set `VOYAGE_RERANK=off` to use 1.

</details>

<details>
<summary><b>Scripts</b></summary>

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` / `npm start` | Production build / serve |
| `npm test` | Unit and route tests (no network) |
| `npm run lint`, `npx tsc --noEmit` | Lint and type-check |
| `npm run db:migrate` | Apply pending SQL migrations |
| `npm run eval` | Live evals: retrieval hit rate on `eval/golden.json` plus a features check. `EVAL_LLM=1` also tests answers; `EVAL_PACE_MS=45000` on Voyage's free tier |
| `npm run test:e2e` | Playwright end-to-end against a running app (Clerk development keys) |

</details>

## Status

- [x] Upload, extraction, chunking, background indexing with retry
- [x] Hybrid retrieval with reranking and follow-up rewriting
- [x] Cited, streamed answers; reader that jumps to the passage
- [x] OCR for scanned PDFs; DOCX section citations
- [x] Workspaces and library chat
- [x] Welcome page, scripted demo, ⌘K palette
- [ ] Durable ingestion queue for long PDFs on serverless hosts ([ROADMAP.md](./ROADMAP.md))

## License

[MIT](./LICENSE)

---

<div align="center">

Built by [Saksham](https://github.com/saksham101s) · also see [Argus](https://argus-sooty-eight.vercel.app), AI code review that reads the whole codebase, and [Distributed RAG](https://github.com/saksham101s/Distributed-rag-system)

</div>
