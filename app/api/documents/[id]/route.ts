import { NextResponse } from "next/server";
import { log } from "@/lib/log";
import { handleApiError, isUuid } from "@/lib/api";
import { requireDbUser } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { deleteDocumentFiles } from "@/lib/storage";
import type { DocumentRow } from "../route";

type RouteContext = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "Document not found." }, { status: 404 });

export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await requireDbUser();
    const { id } = await context.params;
    if (!isUuid(id)) return notFound();

    const document = await queryOne<DocumentRow>(
      `SELECT id, filename, status, page_count, error_message, summary, created_at
       FROM documents WHERE id = $1 AND user_id = $2`,
      [id, user.id],
    );
    if (!document) return notFound();
    return NextResponse.json({ document });
  } catch (err) {
    return handleApiError(err, "Could not load that document. Try again.");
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
