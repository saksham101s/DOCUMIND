import { query } from "./db";

export type RecentChat = {
  id: string;
  title: string | null;
  created_at: string;
  document_id: string | null;
  workspace_id: string | null;
  filename: string | null;
  workspace_name: string | null;
  workspace_color: string | null;
  question_count: number;
};

/** The user's chats in every scope, newest first, with the names needed to label them. */
export async function recentChats(userId: string, limit = 50): Promise<RecentChat[]> {
  return query<RecentChat>(
    `SELECT c.id, c.title, c.created_at, c.document_id, c.workspace_id,
            d.filename, w.name AS workspace_name, w.color AS workspace_color,
            (SELECT count(*)::int FROM messages m WHERE m.chat_id = c.id AND m.role = 'user') AS question_count
     FROM chats c
     LEFT JOIN documents d ON d.id = c.document_id
     LEFT JOIN workspaces w ON w.id = c.workspace_id
     WHERE c.user_id = $1
     ORDER BY c.created_at DESC LIMIT $2`,
    [userId, limit],
  );
}

/** Where a chat lives, and how to label its scope. */
export function chatLink(c: RecentChat): { href: string; scopeLabel: string; scopeColor?: string } {
  if (c.document_id) return { href: `/documents/${c.document_id}?chat=${c.id}`, scopeLabel: c.filename ?? "Document" };
  if (c.workspace_id)
    return {
      href: `/workspaces/${c.workspace_id}/chat?chat=${c.id}`,
      scopeLabel: c.workspace_name ?? "Workspace",
      scopeColor: c.workspace_color ?? undefined,
    };
  return { href: `/chat?chat=${c.id}`, scopeLabel: "All documents" };
}
