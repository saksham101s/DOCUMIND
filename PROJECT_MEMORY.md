# DocuMind — Project Memory

> Read this FIRST each session (then `ARCHITECTURE.md`, `ISSUES_RESOLVED.md`) instead of re-reading the codebase.
> Update at the end of every working session: state, decisions, next steps.

## Current state (2026-12-06, end of session)
- Branch `feat/openrouter-and-roadmap` holds all work since 2026-12-04 (not merged to `main`).
- Next 16.5.0, Node 22, npm audit 0. tsc / lint / **50 unit+route tests** / build green.
  **Playwright e2e 2/2 pass** and the live evals (retrieval + features) pass against the real services.
- LLM: OpenRouter **free NVIDIA Nemotron** models by default (`lib/llm.ts`): Ultra 550B for chat,
  Super-VL for rewrite, summary and OCR, Lightning as fallback. No credit needed, but the limits are
  **20 requests/min and 50/day** (1,000/day after $10 of credit). `/api/health` shows how many are left.
- Features done: library (multi-document) chat at `/chat`, summaries + suggested questions,
  DOCX section citations, free OCR (local page render, then the vision model), structured logs,
  DEPLOY.md.
- Voyage still has **no payment method**, so 3 requests/min (each question uses 2). Owner action.
- Supabase is up. Migrations 001–003 are applied. The bucket is private.
- Clerk dev instance has an e2e test user, `documind-e2e+clerk_test@example.com`, created by `e2e/global-setup.ts`.
- `ROADMAP.md`: everything is done except native provider citations and a durable queue (both deliberately skipped).

## How to run / verify
```bash
npm install
npx tsc --noEmit && npm run lint && npm test && npm run build
npm run db:migrate     # pending SQL migrations
npm run dev            # http://localhost:3000
npm run eval           # live evals (EVAL_PACE_MS=45000 on Voyage free tier, EVAL_LLM=1 for answers)
npm run test:e2e       # Playwright e2e (Clerk dev keys; reuses/starts dev server; E2E_PACE_MS for Voyage)
```
Smoke test without auth: `/` → 200, `/dashboard` → 307, `/api/*` → 401, `/api/health` → 200 + all-true checks.
If `npm install` crashes with `reading 'edgesOut'` (npm 10 bug), use `npx npm@11 install`.

## Decisions log
| Date | Decision | Why |
|---|---|---|
| 2026-10-28 | Use `@supabase/storage-js` instead of full `supabase-js` client | full client crashes on Node < 22 (Realtime WebSocket) |
| 2026-10-28 | No global ANN index on chunks; btree on `document_id` | all retrieval is per-document; IVFFlat + filter lost results |
| 2026-10-28 | Regenerated `package-lock.json` | `npm audit fix` crashes (npm bug); needed to clear vulns |
| 2026-12-04 | LLM via OpenRouter (REST, no SDK); Sonnet 5.5 + Haiku 5.5 rewrites + Gemini fallback | owner provided OpenRouter key; Anthropic key invalid |
| 2026-12-04 | Ingestion in `after()` (202), not a queue | simplest fix; durable queue only if deploying serverless with long PDFs |
| 2026-12-04 | Hybrid search (FTS + vector, RRF) + Voyage rerank | exact terms/codes were missed by pure vector search |
| 2026-12-04 | Save user+assistant message together after the answer | no orphan questions / empty chats on failure |
| 2026-12-04 | Storage bucket private; files via signed-URL route | uploaded documents were publicly downloadable |
| 2026-12-04 | `"type": "module"`, npm 11 for installs | removes Vite/Tailwind ESM warnings; npm 10 arborist crash |
| 2026-12-06 | Default LLMs = free NVIDIA Nemotron (Ultra 550B chat, Super-VL fast/vision, Lightning fallback), reasoning off | owner asked for the free NVIDIA model; benchmarked 4 free NVIDIA models (all cite correctly; these were fastest/best) |
| 2026-12-06 | OCR via locally rendered page images, not PDF file input | OpenRouter file inputs need ≥$0.50 balance; images work on free models |
| 2026-12-06 | Rewrite only referential follow-ups; don't retry daily-cap 429s | free tier is 50 requests/day |
| 2026-12-06 | Library chat = chats.document_id NULL; exact scan over the user's chunks | simplest; ANN only needed at much larger scale |
| 2026-12-06 | E2E via @clerk/testing ticket sign-in against the Clerk dev instance | no passwords/codes; runs locally and as a manual CI job |

## Conventions
- Next 16: `proxy.ts` (not middleware.ts); `params` is a Promise. Check `node_modules/next/dist/docs/` before new APIs.
- API handlers: `requireDbUser()` first, scope every query by `user.id`, map `AuthError` → 401 via local `handleError`.
- DB access: `query` / `queryOne` from `lib/db.ts`, parameterised SQL only.
- Schema changes: edit `db/schema.sql` **and** add `db/migrations/NNN_*.sql` for existing DBs.
- Errors: throw `UserFacingError` for messages users may see; route handlers use `handleApiError`.
- Outbound HTTP: `fetchWithRetry` (lib/http.ts). Validate ids with `isUuid` before SQL.
- Tests: `lib/**/*.test.ts`, `app/**/*.test.ts` (Vitest, offline, mock `@/lib/db`/`@/lib/auth`); live checks in `eval/`; browser e2e in `e2e/`.
- Logging: `log.info|warn|error("area.event", {fields, err})` from `lib/log.ts` — no bare console.*.
- LLM requests are a scarce resource on the free tier: avoid adding per-question calls.
- UI tokens: `ink`, `ink-soft`, `paper`, `marker` (lime accent), `rule` (indigo), `muted`; `font-display`, `font-mono-label`.

## Owner's plan
_(pending — owner will explain goals and approach next session; record them here.)_

## Next steps
- [ ] Owner: add a Voyage payment method (biggest remaining limiter). Optional: $10 OpenRouter credit → 1,000 free requests/day.
- [ ] Owner: review + merge `feat/openrouter-and-roadmap` into `main`; add GitHub secrets (see DEPLOY.md / ci.yml).
- [ ] Owner: pick a deploy target (DEPLOY.md) and create a Clerk production instance.
- [ ] Hear owner's plan; record it above.
- [ ] Ideas beyond the roadmap: per-document sharing, chat export to PDF, usage dashboard, HNSW for large libraries.
