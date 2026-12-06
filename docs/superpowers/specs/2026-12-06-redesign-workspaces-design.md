# DocuMind redesign: welcome page, app shell, workspaces, demo

Date: 2026-12-06. Approved by the owner after the questions and mockups (`.superpowers/brainstorm/…/redesign-v1.html`).

## Intent
Make DocuMind look and work like a product a real team built. It serves two audiences equally:
- real users who upload documents and come back;
- visitors who look once (portfolio/recruiters) and need to see what it does and how it's built.

Remove the "AI-generated" look: uppercase mono labels everywhere, rounded pill buttons that scale on hover,
lime glow, identical card grids, "→" on every button.

## Decisions (owner)
| Topic | Decision |
|---|---|
| Audience | Both equally |
| Workspaces | App-section navigation **and** user-created workspaces (folders) |
| Document ↔ workspace | Exactly one workspace per document; a default "General" holds unsorted ones; documents can be moved |
| Chat scope | Per document, per workspace ("Ask this workspace"), and across everything |
| Sidebar order | Home · Ask all documents · Recent chats / WORKSPACES (+ New) / Demo · Help · account |
| First visit | Home with a 4-step get-started checklist (workspace, upload, ask, demo) |
| Demo | Scripted, interactive, no sign-in, no AI quota used |
| Visual | Refined dark (Linear/Vercel-like), **monochrome** accent (last pick in the mockup; one token to change) |

## Approaches considered
- **Workspaces as folders (chosen):** `workspaces` table, `documents.workspace_id`, `chats.workspace_id`. Simple
  ownership and deletion rules.
- Tags (many-to-many): more flexible, but moving and deleting are ambiguous. Rejected by the owner.
- Navigation only: no schema change, but doesn't give "Ask this workspace". Rejected by the owner.

For the demo, a live signed-out demo was rejected: it would spend the 50/day free AI quota.

## Data model (migration 004)
- `workspaces(id, user_id, name, color, is_default, created_at)`, with one default per user (partial unique index).
- `documents.workspace_id → workspaces ON DELETE SET NULL`. The app always sets it; existing rows are backfilled
  into each user's General workspace.
- `chats.workspace_id → workspaces ON DELETE CASCADE`.
- Chat scope:
  - document: `document_id` set;
  - workspace: `workspace_id` set, `document_id` null;
  - library: both null.
- Deleting a workspace moves its documents to General and deletes its chats. General can't be deleted.

## Pages
- Public: `/` welcome page and `/demo`.
- App: the `(app)` route group shares one layout with the sidebar. It contains:
  - `/dashboard` (Home), `/chat` (ask all), `/chats` (recent);
  - `/workspaces/[id]` (documents and chats) and `/workspaces/[id]/chat`;
  - `/documents/[id]` (reader + chat), `/settings`, `/help`.
- ⌘K command palette for navigation and documents.
- Document reader: the left pane shows the document text, rebuilt from its chunks with the overlap removed. The
  right pane is the chat. Clicking a citation scrolls to the passage and highlights it.

## Motion
- Short and purposeful (120–240ms, ease-out): page enter fade/rise via `template.tsx`, dialog scale-in, skeletons,
  a streaming caret, and a highlight pulse on cited passages.
- Scroll reveal on the welcome page.
- Everything is disabled under `prefers-reduced-motion`.

## Left to the builder
Copy, icons (inline SVG, no new icon dependency), exact spacing, palette and colour presets for workspaces.
