# DocuMind — Project Memory

> Read this FIRST each session (then `ARCHITECTURE.md`, `ISSUES_RESOLVED.md`) instead of re-reading the codebase.
> Update at the end of every working session: state, decisions, next steps.

## Current state (2026-12-06, end of redesign session)
- Branch `feat/openrouter-and-roadmap` holds all work since 2026-12-04 (not merged to `main`).
- Next 16.5.0, Node 22, npm audit 0. tsc / lint / **68 unit+route tests** / build green.
  **Playwright e2e 3/3 pass** (incl. signed-out demo walkthrough) and the live evals (retrieval + features) pass against the real services.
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
- **Redesign (2026-12-06, later):** refined-dark monochrome UI. Public welcome page `/` and scripted demo `/demo`.
  Signed-in app under `app/(app)/` with a sidebar (Home · Ask all documents · Recent chats / Workspaces / Demo ·
  Help · Settings) and a ⌘K palette. **Workspaces** (migration 004, applied): one per document, "General" is
  the default, and chat can be scoped to a workspace. The document page is a split reader + chat; citations
  scroll to the highlighted passage. Design spec: `docs/superpowers/specs/2026-12-06-redesign-workspaces-design.md`.

- **Repo polish (2026-12-07):** README rewritten in the same layout as Argus (centred header, badges, demo GIF,
  Why / How an answer is made / Does it work? / Screenshots / Features / Engineering notes / Stack / Status).
  GIF and screenshots in `docs/images/`, recorded from the scripted `/demo` and the welcome page.
  Added LICENSE (MIT), CONTRIBUTING.md, SECURITY.md. No code changes.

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
| 2026-12-06 | Workspaces: exactly one per document, default "General", delete moves docs to General | owner chose; simplest mental model, no orphan docs |
| 2026-12-06 | Chat scope columns: document_id / workspace_id / both NULL = library | reuses one chats table and one retrieval path |
| 2026-12-06 | Refined dark, monochrome accent, Inter + JetBrains Mono; no gradients/emoji/glow | owner asked to remove "AI slop"; picked from mockups |
| 2026-12-06 | Demo is scripted (no AI, no account) | free-tier quota is tiny; demo must always work |
| 2026-12-06 | Signed-in pages in route group `app/(app)` with shared AppShell layout | one sidebar, per-page enter animation via template.tsx |
| 2026-12-06 | Settings uses Clerk's profile dialog, not embedded `<UserProfile>` | embedded component overflowed the column |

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
- UI tokens (globals.css `@theme`): `bg`, `surface(-2/-3)`, `line(-soft)`, `fg(-2/-3)`, `accent`, `ok/warn/bad`, `ws-*`. Buttons via `buttonClass()`; icons in `components/ui/icons.tsx`; no emoji, gradients or glow. Motion: `animate-enter|fade|pop`, respect reduced motion.

## Owner's plan
- Audience: individuals **and** teams equally. Wants a professional product site, not a "vibe-coded" look.
- Wants a welcome page → demo → app flow, workspaces in the sidebar, smooth transitions.
- Prefers autonomy: finish and commit, report owner-only actions at the end.

## Next steps
- [ ] Owner: add a Voyage payment method (biggest remaining limiter). Optional: $10 OpenRouter credit → 1,000 free requests/day.
- [ ] Owner: review + merge `feat/openrouter-and-roadmap` into `main`; add GitHub secrets (see DEPLOY.md / ci.yml).
- [ ] Owner: pick a deploy target (DEPLOY.md) and create a Clerk production instance.
- [ ] Owner: review the redesign in the browser (`/`, `/demo`, `/dashboard`) and say what to change.
- [ ] Ideas: workspace sharing with teammates (fits the "teams" audience), drag-and-drop between workspaces,
      light theme, chat export to PDF, HNSW for large libraries.
