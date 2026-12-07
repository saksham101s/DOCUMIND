# Contributing

Issues and pull requests are welcome. For anything bigger than a small fix,
open an issue first so we can agree on the approach.

## Setup

```bash
npm install          # if npm 10 crashes with "reading 'edgesOut'", use: npx npm@11 install
cp .env.example .env.local
npm run dev
```

The scripted demo at `/demo` works without any keys.

## Before you open a pull request

```bash
npx tsc --noEmit && npm run lint && npm test && npm run build
```

If a change touches retrieval, run `npm run eval` and include the hit rate
before and after.

## Conventions

- Next.js 16: `proxy.ts`, not `middleware.ts`; `params` is a Promise.
- API handlers call `requireDbUser()` first and scope every query by the user's id.
- Parameterised SQL only, through `lib/db.ts`.
- Schema changes: edit `db/schema.sql` and add a `db/migrations/NNN_*.sql`.
- Errors users may see are thrown as `UserFacingError`; everything else is logged, never sent.
- Free-tier LLM requests are scarce: avoid adding calls per question.
