import { StorageClient } from "@supabase/storage-js";

const BUCKET = "documents";
/** Signed links for the document viewer stay valid this long. */
const SIGNED_URL_TTL_SECONDS = 60 * 10;

/**
 * Storage-only client. The full supabase-js client also boots a Realtime
 * client we don't need. The bucket is private: files are served via signed URLs.
 */
function getStorage() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
  }
  return new StorageClient(`${url.replace(/\/$/, "")}/storage/v1`, {
    apikey: key,
    Authorization: `Bearer ${key}`,
  });
}

export function storagePath(userId: string, documentId: string, filename: string): string {
  const safeName = filename.replace(/[^\w.\-()]/g, "_");
  return `${userId}/${documentId}/${safeName}`;
}

/** Upload raw file bytes; returns the storage path (stored in documents.file_url). */
export async function uploadDocumentFile(
  userId: string,
  documentId: string,
  filename: string,
  buffer: Buffer,
  contentType: string,
): Promise<string> {
  const path = storagePath(userId, documentId, filename);
  const { error } = await getStorage().from(BUCKET).upload(path, buffer, {
    contentType,
    upsert: true,
  });
  if (error) throw new Error(`Storage upload failed: ${error.message}`);
  return path;
}

/** Find the stored file for a document (path layout: userId/documentId/name). */
async function findDocumentPath(userId: string, documentId: string): Promise<string | null> {
  const prefix = `${userId}/${documentId}`;
  const { data, error } = await getStorage().from(BUCKET).list(prefix);
  if (error || !data?.length) return null;
  return `${prefix}/${data[0]!.name}`;
}

export async function downloadDocumentFile(userId: string, documentId: string): Promise<Buffer> {
  const path = await findDocumentPath(userId, documentId);
  if (!path) throw new Error("Stored file not found.");
  const { data, error } = await getStorage().from(BUCKET).download(path);
  if (error || !data) throw new Error(`Storage download failed: ${error?.message}`);
  return Buffer.from(await data.arrayBuffer());
}

/** Short-lived signed URL to view the original file. */
export async function signedDocumentUrl(userId: string, documentId: string): Promise<string | null> {
  const path = await findDocumentPath(userId, documentId);
  if (!path) return null;
  const { data, error } = await getStorage()
    .from(BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error || !data) return null;
  return data.signedUrl;
}

/** Remove all files under a document prefix (best-effort). */
export async function deleteDocumentFiles(userId: string, documentId: string): Promise<void> {
  const storage = getStorage();
  const prefix = `${userId}/${documentId}`;
  const { data: files, error } = await storage.from(BUCKET).list(prefix);
  if (error || !files?.length) return;
  await storage.from(BUCKET).remove(files.map((f) => `${prefix}/${f.name}`));
}

/** Health check helper: can we reach the bucket? */
export async function storageReachable(): Promise<boolean> {
  const { error } = await getStorage().from(BUCKET).list("", { limit: 1 });
  return !error;
}
