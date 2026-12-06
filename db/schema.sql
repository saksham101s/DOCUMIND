-- DocuMind database schema (PostgreSQL + pgvector)
-- Fresh installs: run this file, then `npm run db:migrate` (records migrations as applied).
-- Existing databases: `npm run db:migrate` only.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clerk_user_id TEXT UNIQUE NOT NULL,
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'gray',
  is_default BOOLEAN NOT NULL DEFAULT FALSE, -- the "General" workspace; one per user, not deletable
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS workspaces_one_default_per_user ON workspaces (user_id) WHERE is_default;
CREATE INDEX IF NOT EXISTS workspaces_user_idx ON workspaces (user_id, created_at);

CREATE TABLE IF NOT EXISTS documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  workspace_id UUID REFERENCES workspaces(id) ON DELETE SET NULL, -- always set by the app
  filename TEXT NOT NULL,
  file_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued', -- queued | processing | ready | error
  page_count INT,
  error_message TEXT,
  summary TEXT,                 -- short overview generated at ingestion
  suggested_questions JSONB,    -- string[] shown as starter prompts
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS document_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  embedding VECTOR(1024),
  chunk_index INT NOT NULL,
  page_number INT,
  section TEXT,                 -- heading title for unpaged formats (DOCX)
  -- Full-text vector for hybrid (keyword + vector) retrieval.
  content_tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS document_chunks_content_tsv_idx
  ON document_chunks USING GIN (content_tsv);

-- Retrieval is always scoped to one document (a few hundred chunks), so an
-- exact scan via the document_id index is fast and has perfect recall. A global
-- IVFFlat index would scan 1 of 100 lists and then filter by document_id,
-- often returning fewer than top-k (or zero) chunks. See ISSUES_RESOLVED.md.
CREATE INDEX IF NOT EXISTS document_chunks_document_id_idx
  ON document_chunks (document_id);

CREATE TABLE IF NOT EXISTS chats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  document_id UUID REFERENCES documents(id) ON DELETE CASCADE,   -- document chat
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE, -- workspace chat (both NULL = library chat)
  title TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id UUID REFERENCES chats(id) ON DELETE CASCADE,
  role TEXT NOT NULL, -- user | assistant
  content TEXT NOT NULL,
  citations JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS documents_user_id_idx ON documents (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS chats_document_user_idx ON chats (document_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS messages_chat_id_idx ON messages (chat_id, created_at);
CREATE INDEX IF NOT EXISTS documents_workspace_idx ON documents (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS chats_user_created_idx ON chats (user_id, created_at DESC);
