import { after, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { handleApiError, isUuid } from "@/lib/api";
import { requireDbUser } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { assertCanUpload } from "@/lib/limits";
import { processDocument } from "@/lib/process-document";
import { uploadDocumentFile } from "@/lib/storage";
import { hasValidSignature, isAllowedFile } from "@/lib/text-extract";
import { ensureDefaultWorkspace, ownedWorkspace } from "@/lib/workspaces";

/** Indexing runs in after(); give it room (platform permitting). */
export const maxDuration = 300;

/** Matches the "up to 25MB" promise in UploadDropzone. */
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export type DocumentRow = {
  id: string;
  filename: string;
  status: string;
  page_count: number | null;
  error_message: string | null;
  summary: string | null;
  workspace_id: string | null;
  created_at: string;
};

export const DOCUMENT_COLUMNS = "id, filename, status, page_count, error_message, summary, workspace_id, created_at";

/** All of the user's documents, or one workspace's (?workspaceId=), newest first. */
export async function GET(request: Request) {
  try {
    const user = await requireDbUser();
    const workspaceId = new URL(request.url).searchParams.get("workspaceId");
    if (workspaceId !== null && !isUuid(workspaceId)) return NextResponse.json({ documents: [] });
    const documents = await query<DocumentRow>(
      `SELECT ${DOCUMENT_COLUMNS} FROM documents
       WHERE user_id = $1 AND ($2::uuid IS NULL OR workspace_id = $2::uuid)
       ORDER BY created_at DESC`,
      [user.id, workspaceId],
    );
    return NextResponse.json({ documents });
  } catch (err) {
    return handleApiError(err, "Could not load documents. Try again.");
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireDbUser();
    await assertCanUpload(user.id);

    const formData = await request.formData();
    const file = formData.get("file");
    const requestedWorkspace = formData.get("workspaceId");

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "Choose a PDF, TXT, or DOCX file to upload." }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "That file is larger than 25MB. Upload a smaller file." }, { status: 413 });
    }
    if (file.size === 0) {
      return NextResponse.json({ error: "That file is empty." }, { status: 400 });
    }
    if (!isAllowedFile(file.name, file.type)) {
      return NextResponse.json({ error: "That file type is not supported. Upload a PDF, TXT, or DOCX." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!hasValidSignature(buffer, file.name)) {
      return NextResponse.json(
        { error: "The file's contents don't match its extension. Upload a real PDF, TXT, or DOCX." },
        { status: 400 },
      );
    }

    // Upload into the chosen workspace if the user owns it, else into General.
    const workspace =
      (isUuid(requestedWorkspace) ? await ownedWorkspace(requestedWorkspace, user.id) : null) ??
      (await ensureDefaultWorkspace(user.id));

    const documentId = randomUUID();
    const storagePath = await uploadDocumentFile(
      user.id,
      documentId,
      file.name,
      buffer,
      file.type || "application/octet-stream",
    );

    const document = await queryOne<DocumentRow>(
      `INSERT INTO documents (id, user_id, workspace_id, filename, file_url, status)
       VALUES ($1, $2, $3, $4, $5, 'queued')
       RETURNING ${DOCUMENT_COLUMNS}`,
      [documentId, user.id, workspace.id, file.name, storagePath],
    );

    // Index after the response is sent; the dashboard polls status.
    after(() => processDocument(documentId, buffer, file.name));

    return NextResponse.json({ document }, { status: 202 });
  } catch (err) {
    return handleApiError(err, "Upload failed. Try again.");
  }
}
