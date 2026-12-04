# DocuMind — Project Memory

> Read this FIRST each session (then `ARCHITECTURE.md`, `ISSUES_RESOLVED.md`) instead of re-reading the codebase.
> Update at the end of every working session: state, decisions, next steps.

## Current state (2026-12-04, end of session)
- Branch `feat/openrouter-and-roadmap` holds this session's work (not merged to `main`).
- Next **16.5.0**, Node 22, npm audit **0 vulns**. tsc / lint / **34 tests** / build all green.
- LLM is **OpenRouter** (`lib/llm.ts`, env `OPEN_ROUTER_API_KEY`); the Anthropic SDK has been removed.
  ⚠️ The OpenRouter account has **$0 credit**: chat works briefly on the free allowance, and OCR (file
  input) needs at least $0.50.
- Voyage works, but ⚠️ **no payment method = 3 requests/min**. A question uses 2 (embed + rerank).
  `VOYAGE_RERANK=off` drops it to 1.
- Supabase is up. Migrations 001 and 002 are applied (tracked in `schema_migrations`). The bucket is now **private**.
- `ROADMAP.md` has the gap list with per-item status. Nearly all items are done; the rest are listed there.

## How to run / verify
```bash
npm install
npx tsc --noEmit && npm run lint && npm test && npm run build
npm run db:migrate     # pending SQL migrations
npm run dev            # http://localhost:3000
npm run eval           # live retrieval eval (EVAL_PACE_MS=45000 on Voyage free tier, EVAL_LLM=1 for answers)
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

## Conventions
- Next 16: `proxy.ts` (not middleware.ts); `params` is a Promise. Check `node_modules/next/dist/docs/` before new APIs.
- API handlers: `requireDbUser()` first, scope every query by `user.id`, map `AuthError` → 401 via local `handleError`.
- DB access: `query` / `queryOne` from `lib/db.ts`, parameterised SQL only.
- Schema changes: edit `db/schema.sql` **and** add `db/migrations/NNN_*.sql` for existing DBs.
- Errors: throw `UserFacingError` for messages users may see; route handlers use `handleApiError`.
- Outbound HTTP: `fetchWithRetry` (lib/http.ts). Validate ids with `isUuid` before SQL.
- Tests: `lib/**/*.test.ts`, `app/**/*.test.ts` (Vitest, offline, mock `@/lib/db`/`@/lib/auth`); live checks in `eval/`.
- UI tokens: `ink`, `ink-soft`, `paper`, `marker` (lime accent), `rule` (indigo), `muted`; `font-display`, `font-mono-label`.

## Owner's plan
_(pending — owner will explain goals and approach next session; record them here.)_

## Next steps
- [ ] Owner: add OpenRouter credits; add a Voyage payment method.
- [ ] Owner: review + merge `feat/openrouter-and-roadmap` into `main`; add `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` as a GitHub secret for CI.
- [ ] After credits: manual end-to-end in the browser (upload → chat → follow-up → stop → citation "open original"), and an OCR upload.
- [ ] Hear owner's plan; record it above.
- [ ] Remaining roadmap: Playwright e2e, multi-document chat, doc summaries, DOCX section locators, structured logging, deploy target.
