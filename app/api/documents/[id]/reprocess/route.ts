import { after, NextResponse } from "next/server";
import { log } from "@/lib/log";
import { handleApiError, isUuid } from "@/lib/api";
import { requireDbUser } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { processDocument } from "@/lib/process-document";
import { downloadDocumentFile } from "@/lib/storage";

export const maxDuration = 300;

type RouteContext = { params: Promise<{ id: string }> };

/** Retry indexing a document (e.g. after an error) from its stored file. */
export async function POST(_request: Request, context: RouteContext) {
  try {
    const user = await requireDbUser();
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ error: "Document not found." }, { status: 404 });

    // Claim the document atomically so double-clicks don't start two jobs.
    const document = await queryOne<{ id: string; filename: string }>(
      `UPDATE documents SET status = 'queued', error_message = NULL
       WHERE id = $1 AND user_id = $2
         AND (status IN ('error', 'ready')
              -- after() is best-effort: allow rescuing jobs lost to a server restart.
              OR (status IN ('queued', 'processing') AND created_at < NOW() - INTERVAL '15 minutes'))
       RETURNING id, filename`,
      [id, user.id],
    );
    if (!document) {
      return NextResponse.json(
        { error: "Document not found, or it is already being processed." },
        { status: 409 },
      );
    }

    after(async () => {
      try {
        const buffer = await downloadDocumentFile(user.id, id);
        await processDocument(id, buffer, document.filename);
      } catch (err) {
        log.error("ingest.reprocess_failed", { documentId: id, err });
        await queryOne(
          `UPDATE documents SET status = 'error', error_message = $2 WHERE id = $1`,
          [id, "The original file could not be loaded. Delete and upload it again."],
        ).catch(() => {});
      }
    });

    return NextResponse.json({ ok: true }, { status: 202 });
  } catch (err) {
    return handleApiError(err, "Could not restart processing. Try again.");
  }
}
