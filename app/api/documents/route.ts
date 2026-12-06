import { after, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { handleApiError } from "@/lib/api";
import { requireDbUser } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { assertCanUpload } from "@/lib/limits";
import { processDocument } from "@/lib/process-document";
import { uploadDocumentFile } from "@/lib/storage";
import { hasValidSignature, isAllowedFile } from "@/lib/text-extract";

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
  created_at: string;
};

const DOCUMENT_COLUMNS = "id, filename, status, page_count, error_message, summary, created_at";

export async function GET() {
  try {
    const user = await requireDbUser();
    const documents = await query<DocumentRow>(
      `SELECT ${DOCUMENT_COLUMNS} FROM documents WHERE user_id = $1 ORDER BY created_at DESC`,
      [user.id],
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

    const documentId = randomUUID();
    const storagePath = await uploadDocumentFile(
      user.id,
      documentId,
      file.name,
      buffer,
      file.type || "application/octet-stream",
    );

    const document = await queryOne<DocumentRow>(
      `INSERT INTO documents (id, user_id, filename, file_url, status)
       VALUES ($1, $2, $3, $4, 'queued')
       RETURNING ${DOCUMENT_COLUMNS}`,
      [documentId, user.id, file.name, storagePath],
    );

    // Index after the response is sent; the dashboard polls status.
    after(() => processDocument(documentId, buffer, file.name));

    return NextResponse.json({ document }, { status: 202 });
  } catch (err) {
    return handleApiError(err, "Upload failed. Try again.");
  }
}
