# Deploying DocuMind

The app is a standard Next.js 16 server: Route Handlers, `after()`, and Node APIs. The rendering
packages `pdf-parse` and `@napi-rs/canvas` are native, so it needs the **Node.js runtime** (not Edge).
Two good targets:

## Option A: Vercel (recommended for a demo or portfolio)

1. Import the repository, framework preset **Next.js**, Node **22**.
2. Add the environment variables from `.env.example`. At minimum:
   - Clerk keys
   - `DATABASE_URL`, using the Supabase **pooler** URL
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   - `VOYAGE_API_KEY`, `OPENROUTER_API_KEY`
   - `APP_URL`, set to the deployed URL
3. In Clerk, add the production domain. You'll need a production instance for real users; the e2e
   tests only run against the development instance.
4. Run migrations from your machine against the production database: `npm run db:migrate`.
5. Check: `GET /api/health` should return `"ok": true`.

Things to know:
- **Indexing runs in `after()`**, which Vercel keeps alive (via `waitUntil`) up to the route's
  `maxDuration`. The upload and reprocess routes ask for 300s. Your plan must allow that, otherwise
  long PDFs are cut off at the plan's limit. Cut-off jobs show **Retry** after 15 minutes.
- If documents routinely take longer, move ingestion to a durable queue (Inngest, Trigger.dev, or
  Supabase Queues/pgmq). The current code is structured so `processDocument(id, buffer, name)` is the
  only thing a worker needs to call.
- Native modules: confirm a scanned-PDF upload works after the first deploy, since that exercises
  `@napi-rs/canvas`.

## Option B: Any Node host / Docker (Railway, Render, Fly.io, a VPS)

```bash
npm ci && npm run build && npm start   # listens on $PORT or 3000
```

- No request timeout limits `after()`, because it runs in the long-lived Node process. A restart
  mid-index leaves the document "processing" until someone clicks **Retry**.
- Run one instance, or several behind a load balancer. All state lives in Postgres and Storage.
- Put it behind HTTPS and set `APP_URL`.

## Production checklist
- [ ] Clerk **production** instance and keys (`pk_live_`/`sk_live_`).
- [ ] Supabase on a plan that doesn't auto-pause; bucket `documents` is **private**.
- [ ] `npm run db:migrate` applied; `/api/health` shows `ok`.
- [ ] Voyage payment method added (free tier is 3 requests/minute).
- [ ] OpenRouter: free NVIDIA models allow 50 requests/day (1,000/day after $10 of credit). For real
      traffic, buy credit or set `OPENROUTER_MODEL` to a paid model.
- [ ] `CHAT_DAILY_LIMIT` / `UPLOAD_DAILY_LIMIT` set to fit your quotas.
- [ ] Optional: `DATABASE_SSL_CA` to verify the database certificate; `LOG_LEVEL=info`.
- [ ] GitHub secret `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` so CI can build.
