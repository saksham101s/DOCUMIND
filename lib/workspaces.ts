import { query, queryOne } from "./db";
import { UserFacingError } from "./http";

export const WORKSPACE_COLORS = ["gray", "blue", "violet", "green", "amber", "rose"] as const;
export type WorkspaceColor = (typeof WORKSPACE_COLORS)[number];

export type Workspace = {
  id: string;
  name: string;
  color: WorkspaceColor;
  is_default: boolean;
  created_at: string;
};

export type WorkspaceWithCounts = Workspace & { document_count: number; ready_count: number };

export const MAX_WORKSPACE_NAME = 60;
export const MAX_WORKSPACES = 50;

/** Normalise a user-supplied name; throws a user-facing 400 when unusable. */
export function cleanWorkspaceName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (!name) throw new UserFacingError("Give the workspace a name.", 400);
  if (name.length > MAX_WORKSPACE_NAME) {
    throw new UserFacingError(`Workspace names can be at most ${MAX_WORKSPACE_NAME} characters.`, 400);
  }
  return name;
}

export function cleanWorkspaceColor(raw: unknown): WorkspaceColor {
  return WORKSPACE_COLORS.includes(raw as WorkspaceColor) ? (raw as WorkspaceColor) : "gray";
}

/** The user's General workspace, created on first need (idempotent under races). */
export async function ensureDefaultWorkspace(userId: string): Promise<Workspace> {
  const existing = await queryOne<Workspace>(
    `SELECT id, name, color, is_default, created_at FROM workspaces WHERE user_id = $1 AND is_default`,
    [userId],
  );
  if (existing) return existing;
  const created = await queryOne<Workspace>(
    `INSERT INTO workspaces (user_id, name, color, is_default) VALUES ($1, 'General', 'gray', TRUE)
     ON CONFLICT (user_id) WHERE is_default DO NOTHING
     RETURNING id, name, color, is_default, created_at`,
    [userId],
  );
  if (created) return created;
  const raced = await queryOne<Workspace>(
    `SELECT id, name, color, is_default, created_at FROM workspaces WHERE user_id = $1 AND is_default`,
    [userId],
  );
  if (!raced) throw new Error("Could not create the default workspace");
  return raced;
}

export async function ownedWorkspace(id: string, userId: string): Promise<Workspace | null> {
  return queryOne<Workspace>(
    `SELECT id, name, color, is_default, created_at FROM workspaces WHERE id = $1 AND user_id = $2`,
    [id, userId],
  );
}

/** All workspaces, General first, then by creation; with document counts. */
export async function listWorkspaces(userId: string): Promise<WorkspaceWithCounts[]> {
  await ensureDefaultWorkspace(userId);
  const rows = await query<Workspace & { document_count: string; ready_count: string }>(
    `SELECT w.id, w.name, w.color, w.is_default, w.created_at,
            count(d.id) AS document_count,
            count(d.id) FILTER (WHERE d.status = 'ready') AS ready_count
     FROM workspaces w LEFT JOIN documents d ON d.workspace_id = w.id
     WHERE w.user_id = $1
     GROUP BY w.id
     ORDER BY w.is_default DESC, w.created_at ASC`,
    [userId],
  );
  return rows.map((r) => ({
    ...r,
    document_count: Number(r.document_count),
    ready_count: Number(r.ready_count),
  }));
}
