import { isUuid } from "./api";
import { queryOne } from "./db";
import type { SearchScope } from "./retrieval";

/** What a chat searches: one document, one workspace, or every ready document the user has. */
export type ChatScope =
  | { kind: "document"; documentId: string }
  | { kind: "workspace"; workspaceId: string }
  | { kind: "library" };

/**
 * Read the scope from request input. documentId wins over workspaceId; neither = library.
 * Returns null when an id is present but malformed.
 */
export function parseChatScope(documentId: unknown, workspaceId: unknown): ChatScope | null {
  const present = (v: unknown) => v !== undefined && v !== null && v !== "";
  if (present(documentId)) return isUuid(documentId) ? { kind: "document", documentId } : null;
  if (present(workspaceId)) return isUuid(workspaceId) ? { kind: "workspace", workspaceId } : null;
  return { kind: "library" };
}

/** chats.document_id / chats.workspace_id values for a scope. */
export function scopeColumns(scope: ChatScope): [string | null, string | null] {
  if (scope.kind === "document") return [scope.documentId, null];
  if (scope.kind === "workspace") return [null, scope.workspaceId];
  return [null, null];
}

export function searchScopeFor(scope: ChatScope, userId: string): SearchScope {
  if (scope.kind === "document") return { documentId: scope.documentId };
  if (scope.kind === "workspace") return { workspaceId: scope.workspaceId };
  return { userId };
}

/** True when the user owns the scope and it has at least one ready document. */
export async function scopeAvailable(scope: ChatScope, userId: string): Promise<boolean> {
  const row =
    scope.kind === "document"
      ? await queryOne(`SELECT id FROM documents WHERE id = $1 AND user_id = $2 AND status = 'ready'`, [
          scope.documentId,
          userId,
        ])
      : scope.kind === "workspace"
        ? await queryOne(
            `SELECT d.id FROM documents d JOIN workspaces w ON w.id = d.workspace_id
             WHERE w.id = $1 AND w.user_id = $2 AND d.status = 'ready' LIMIT 1`,
            [scope.workspaceId, userId],
          )
        : await queryOne(`SELECT id FROM documents WHERE user_id = $1 AND status = 'ready' LIMIT 1`, [userId]);
  return row !== null;
}

export function scopeUnavailableMessage(scope: ChatScope): string {
  if (scope.kind === "document") return "This document is not ready for questions yet.";
  if (scope.kind === "workspace") return "This workspace has no ready documents yet. Upload one and wait until it is Ready.";
  return "Upload a document (and wait until it is Ready) before asking across your documents.";
}
