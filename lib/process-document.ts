import { chunkText } from "./chunking";
import { embedTexts, toVectorLiteral } from "./embeddings";
import { query } from "./db";
import { publicErrorMessage, UserFacingError } from "./http";
import { summarizeDocument, transcribePdf } from "./llm";
import { log } from "./log";
import { extractText, getExtension, type ExtractedDocument } from "./text-extract";

const EMBED_BATCH_SIZE = 32;
/** Scanned PDFs above this size are not sent to OCR (token/cost guard). */
const OCR_MAX_BYTES = 10 * 1024 * 1024;
/** ...and above this many pages (4 pages per request; free models cap requests per day). */
const OCR_MAX_PAGES = 20;

/**
 * Extract, chunk, embed, and persist a document. Idempotent: existing chunks
 * are cleared first, and partial chunks are removed again on failure.
 * Never throws — the outcome is recorded in documents.status / error_message.
 */
export async function processDocument(
  documentId: string,
  buffer: Buffer,
  filename: string,
): Promise<void> {
  try {
    await setDocumentStatus(documentId, "processing");
    await query(`DELETE FROM document_chunks WHERE document_id = $1`, [documentId]);

    const extracted = await extractWithOcrFallback(buffer, filename);

    const chunks = chunkText(extracted.text, extracted.pages ?? undefined, {}, extracted.sections ?? undefined);
    if (chunks.length === 0) {
      throw new UserFacingError("Could not split the document into searchable sections.");
    }

    // Embed in batches to stay within API limits; one multi-row INSERT per batch.
    for (let i = 0; i < chunks.length; i += EMBED_BATCH_SIZE) {
      const batch = chunks.slice(i, i + EMBED_BATCH_SIZE);
      const embeddings = await embedTexts(batch.map((c) => c.content));

      const params: unknown[] = [documentId];
      const rows = batch.map((chunk, j) => {
        const base = params.length;
        params.push(chunk.content, toVectorLiteral(embeddings[j]!), chunk.chunkIndex, chunk.pageNumber, chunk.section);
        return `($1, $${base + 1}, $${base + 2}::vector, $${base + 3}, $${base + 4}, $${base + 5})`;
      });
      await query(
        `INSERT INTO document_chunks (document_id, content, embedding, chunk_index, page_number, section)
         VALUES ${rows.join(", ")}`,
        params,
      );
    }

    await query(
      `UPDATE documents SET status = 'ready', page_count = $2, error_message = NULL WHERE id = $1`,
      [documentId, extracted.pageCount],
    );
    log.info("ingest.ready", { documentId, chunks: chunks.length, pages: extracted.pageCount });

    // Best-effort overview + starter questions (one fast-model request).
    if (process.env.DOCUMENT_SUMMARIES !== "off") {
      const overview = await summarizeDocument(extracted.text);
      if (overview) {
        await query(`UPDATE documents SET summary = $2, suggested_questions = $3::jsonb WHERE id = $1`, [
          documentId,
          overview.summary,
          JSON.stringify(overview.questions),
        ]).catch((err) => log.warn("ingest.summary_save_failed", { documentId, err }));
      }
    }
  } catch (err) {
    log.error("ingest.failed", { documentId, err });
    await query(`DELETE FROM document_chunks WHERE document_id = $1`, [documentId]).catch(() => {});
    await setDocumentStatus(
      documentId,
      "error",
      publicErrorMessage(err, "Processing failed. Try again, or upload a different file."),
    ).catch((e) => log.error("ingest.status_save_failed", { documentId, err: e }));
  }
}

/** Normal extraction; scanned PDFs (no text layer) fall back to LLM OCR. */
async function extractWithOcrFallback(buffer: Buffer, filename: string): Promise<ExtractedDocument> {
  let extracted: ExtractedDocument;
  try {
    extracted = await extractText(buffer, filename);
  } catch (err) {
    log.warn("ingest.extract_failed", { err });
    throw new UserFacingError("Could not read this file. It may be corrupted or password-protected.");
  }
  if (extracted.text.trim()) return extracted;

  if (getExtension(filename) !== "pdf") {
    throw new UserFacingError("No readable text found in this file.");
  }
  if (buffer.length > OCR_MAX_BYTES) {
    throw new UserFacingError("This PDF has no text layer and is too large to OCR (max 10MB).");
  }
  if ((extracted.pageCount ?? 0) > OCR_MAX_PAGES) {
    throw new UserFacingError(`This PDF has no text layer and is too long to OCR (max ${OCR_MAX_PAGES} pages).`);
  }
  log.info("ingest.ocr", { pages: extracted.pageCount });
  const pages = await transcribePdf(buffer);
  const text = pages.join("\n\n").trim();
  if (!text) throw new UserFacingError("No readable text found in this file, even with OCR.");
  return { text, pages, pageCount: extracted.pageCount ?? pages.length };
}

async function setDocumentStatus(
  documentId: string,
  status: string,
  errorMessage?: string,
): Promise<void> {
  await query(`UPDATE documents SET status = $2, error_message = $3 WHERE id = $1`, [
    documentId,
    status,
    errorMessage ?? null,
  ]);
}
