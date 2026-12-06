import { query } from "./db";
import { embedQuery, rerank, toVectorLiteral } from "./embeddings";
import { log } from "./log";

export type RetrievedChunk = {
  id: string;
  content: string;
  chunk_index: number;
  page_number: number | null;
  /** Heading title for unpaged formats (DOCX). */
  section?: string | null;
  document_id?: string;
  filename?: string;
  similarity: number;
};

export type RankedChunk = RetrievedChunk & { rank: number };

/** Candidates pulled from each of vector + keyword search before fusion/rerank. */
const CANDIDATES = 20;
/** Reciprocal-rank-fusion constant (standard value). */
const RRF_K = 60;

/**
 * Cosine similarity between two equal-length vectors.
 * Exported for unit tests — production search uses pgvector in Postgres.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    normA += a[i]! * a[i]!;
    normB += b[i]! * b[i]!;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/** Rank chunks by cosine similarity to a query embedding (in-memory, for tests). */
export function rankChunksBySimilarity(
  queryEmbedding: number[],
  chunks: Array<{ id: string; embedding: number[]; content: string; page_number?: number | null }>,
  topK = 5,
): RankedChunk[] {
  return chunks
    .map((chunk, idx) => ({
      id: chunk.id,
      content: chunk.content,
      chunk_index: idx,
      page_number: chunk.page_number ?? null,
      similarity: cosineSimilarity(queryEmbedding, chunk.embedding),
    }))
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, topK)
    .map((chunk, rank) => ({ ...chunk, rank: rank + 1 }));
}

/** Which chunks a search may see: one document, one workspace's ready documents, or all of a user's. */
export type SearchScope = { documentId: string } | { workspaceId: string } | { userId: string };

function scopeFilter(scope: SearchScope): string {
  if ("documentId" in scope) return "c.document_id = $2";
  if ("workspaceId" in scope) return "d.workspace_id = $2 AND d.status = 'ready'";
  return "d.user_id = $2 AND d.status = 'ready'";
}

function scopeId(scope: SearchScope): string {
  if ("documentId" in scope) return scope.documentId;
  if ("workspaceId" in scope) return scope.workspaceId;
  return scope.userId;
}

/**
 * Hybrid search SQL: top-N by vector distance + top-N by full-text rank
 * (terms OR-ed so natural-language questions still match), merged with
 * reciprocal rank fusion. Params: $1 vector, $2 document id | user id,
 * $3 query text, $4 limit. The scope filter is one of three fixed strings
 * (callers check ownership of the document / workspace first).
 */
export function hybridSearchSql(scope: SearchScope): string {
  const filter = scopeFilter(scope);
  return `
WITH scoped AS (
  SELECT c.id, c.embedding, c.content_tsv
  FROM document_chunks c JOIN documents d ON d.id = c.document_id
  WHERE ${filter} AND c.embedding IS NOT NULL
),
vec AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY embedding <=> $1::vector) AS r
  FROM scoped
  ORDER BY embedding <=> $1::vector
  LIMIT $4
),
q AS (
  SELECT NULLIF(replace(plainto_tsquery('english', $3)::text, '&', '|'), '')::tsquery AS tsq
),
kw AS (
  SELECT s.id, ROW_NUMBER() OVER (ORDER BY ts_rank_cd(s.content_tsv, q.tsq) DESC) AS r
  FROM scoped s, q
  WHERE q.tsq IS NOT NULL AND s.content_tsv @@ q.tsq
  ORDER BY ts_rank_cd(s.content_tsv, q.tsq) DESC
  LIMIT $4
)
SELECT c.id, c.content, c.chunk_index, c.page_number, c.section, c.document_id, d.filename,
       1 - (c.embedding <=> $1::vector) AS similarity,
       COALESCE(1.0 / (${RRF_K} + vec.r), 0) + COALESCE(1.0 / (${RRF_K} + kw.r), 0) AS score
FROM document_chunks c
JOIN documents d ON d.id = c.document_id
LEFT JOIN vec ON vec.id = c.id
LEFT JOIN kw ON kw.id = c.id
WHERE vec.id IS NOT NULL OR kw.id IS NOT NULL
ORDER BY score DESC
LIMIT $4`;
}

/**
 * Hybrid (vector + keyword) candidates within `scope`, then Voyage rerank
 * down to `topK`. Falls back to fusion order if rerank fails or is off.
 */
export async function retrieveChunks(
  scope: SearchScope,
  question: string,
  topK = 5,
  signal?: AbortSignal,
): Promise<RetrievedChunk[]> {
  const vector = toVectorLiteral(await embedQuery(question, signal));
  const candidates = await query<RetrievedChunk & { score: number }>(hybridSearchSql(scope), [
    vector,
    scopeId(scope),
    question,
    CANDIDATES,
  ]);
  const strip = (row: RetrievedChunk & { score: number }): RetrievedChunk => ({
    id: row.id,
    content: row.content,
    chunk_index: row.chunk_index,
    page_number: row.page_number,
    section: row.section ?? null,
    document_id: row.document_id,
    filename: row.filename,
    similarity: Number(row.similarity),
  });

  if (candidates.length <= topK || process.env.VOYAGE_RERANK === "off") {
    return candidates.slice(0, topK).map(strip);
  }

  try {
    const ranked = await rerank(
      question,
      candidates.map((c) => c.content),
      topK,
      signal,
    );
    return ranked.map((r) => strip(candidates[r.index]!));
  } catch (err) {
    if (signal?.aborted) throw err;
    log.warn("retrieval.rerank_failed", { err });
    return candidates.slice(0, topK).map(strip);
  }
}
