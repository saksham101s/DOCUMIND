-- Workspaces: user-created folders. Each document lives in exactly one workspace.
CREATE TABLE IF NOT EXISTS workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'gray',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS workspaces_one_default_per_user
  ON workspaces (user_id) WHERE is_default;
CREATE INDEX IF NOT EXISTS workspaces_user_idx ON workspaces (user_id, created_at);

ALTER TABLE documents ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES workspaces(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS documents_workspace_idx ON documents (workspace_id, created_at DESC);

-- Chat scope: document_id set = document chat; workspace_id set = workspace chat; both NULL = library chat.
ALTER TABLE chats ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS chats_user_created_idx ON chats (user_id, created_at DESC);

-- Backfill: a "General" workspace for every existing user, holding their existing documents.
INSERT INTO workspaces (user_id, name, color, is_default)
SELECT u.id, 'General', 'gray', TRUE FROM users u
WHERE NOT EXISTS (SELECT 1 FROM workspaces w WHERE w.user_id = u.id AND w.is_default);

UPDATE documents d SET workspace_id = w.id
FROM workspaces w
WHERE d.workspace_id IS NULL AND w.user_id = d.user_id AND w.is_default;
