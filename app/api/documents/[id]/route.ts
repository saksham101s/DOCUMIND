import { NextResponse } from "next/server";
import { log } from "@/lib/log";
import { handleApiError, isUuid } from "@/lib/api";
import { requireDbUser } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { deleteDocumentFiles } from "@/lib/storage";
import { ownedWorkspace } from "@/lib/workspaces";
import { DOCUMENT_COLUMNS, type DocumentRow } from "../route";

type RouteContext = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "Document not found." }, { status: 404 });

export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await requireDbUser();
    const { id } = await context.params;
    if (!isUuid(id)) return notFound();

    const document = await queryOne<DocumentRow>(
      `SELECT ${DOCUMENT_COLUMNS} FROM documents WHERE id = $1 AND user_id = $2`,
      [id, user.id],
    );
    if (!document) return notFound();
    return NextResponse.json({ document });
  } catch (err) {
    return handleApiError(err, "Could not load that document. Try again.");
  }
}

/** Move a document to another of the user's workspaces: body { workspaceId }. */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireDbUser();
    const { id } = await context.params;
    if (!isUuid(id)) return notFound();
    const body = (await request.json().catch(() => ({}))) as { workspaceId?: unknown };
    const workspace = isUuid(body.workspaceId) ? await ownedWorkspace(body.workspaceId, user.id) : null;
    if (!workspace) return NextResponse.json({ error: "Workspace not found." }, { status: 404 });

    const document = await queryOne<DocumentRow>(
      `UPDATE documents SET workspace_id = $3 WHERE id = $1 AND user_id = $2 RETURNING ${DOCUMENT_COLUMNS}`,
      [id, user.id, workspace.id],
    );
    if (!document) return notFound();
    return NextResponse.json({ document });
  } catch (err) {
    return handleApiError(err, "Could not move that document. Try again.");
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const user = await requireDbUser();
    const { id } = await context.params;
    if (!isUuid(id)) return notFound();

    const document = await queryOne<{ id: string }>(
      `SELECT id FROM documents WHERE id = $1 AND user_id = $2`,
      [id, user.id],
    );
    if (!document) return notFound();

    // Storage cleanup is best-effort — never block deleting the DB row on it.
    await deleteDocumentFiles(user.id, id).catch((err) => log.warn("storage.cleanup_failed", { documentId: id, err }));
    await query(`DELETE FROM documents WHERE id = $1 AND user_id = $2`, [id, user.id]);

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, "Could not delete that document. Try again.");
  }
}
