import { fetchWithRetry, UserFacingError } from "./http";
import { log } from "./log";

const VOYAGE_BASE = "https://api.voyageai.com/v1";
const EMBED_MODEL = "voyage-3";
const RERANK_MODEL = "rerank-2";

export type EmbeddingResult = {
  embedding: number[];
  index: number;
};

function apiKey(): string {
  const key = process.env.VOYAGE_API_KEY;
  if (!key) {
    throw new UserFacingError("The embedding service is not configured (VOYAGE_API_KEY missing).", 503);
  }
  return key;
}

async function voyage<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetchWithRetry(`${VOYAGE_BASE}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    log.error("voyage.http_error", { path, status: response.status, body: text.slice(0, 500) });
    throw new UserFacingError(
      response.status === 429
        ? "The embedding service is busy. Try again in a minute."
        : "The embedding service failed. Try again.",
      502,
    );
  }
  return (await response.json()) as T;
}

/** Generate embeddings for document chunks. */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const json = await voyage<{ data: EmbeddingResult[] }>("/embeddings", {
    input: texts,
    model: EMBED_MODEL,
    input_type: "document",
  });
  return json.data.sort((a, b) => a.index - b.index).map((item) => item.embedding);
}

/** Embed a single query string (query input type for asymmetric retrieval). */
export async function embedQuery(text: string, signal?: AbortSignal): Promise<number[]> {
  const json = await voyage<{ data: EmbeddingResult[] }>(
    "/embeddings",
    { input: [text], model: EMBED_MODEL, input_type: "query" },
    signal,
  );
  const embedding = json.data[0]?.embedding;
  if (!embedding?.length) throw new UserFacingError("Could not embed your question. Try again.", 502);
  return embedding;
}

/** Rerank documents for a query. Returns indices into `documents`, best first. */
export async function rerank(
  query: string,
  documents: string[],
  topK: number,
  signal?: AbortSignal,
): Promise<{ index: number; relevance_score: number }[]> {
  if (documents.length === 0) return [];
  const json = await voyage<{ data: { index: number; relevance_score: number }[] }>(
    "/rerank",
    { query, documents, model: RERANK_MODEL, top_k: Math.min(topK, documents.length) },
    signal,
  );
  return json.data;
}

/** Format a number array for pgvector insertion. */
export function toVectorLiteral(values: number[]): string {
  return `[${values.join(",")}]`;
}
