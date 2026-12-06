/**
 * Rebuild readable document text from overlapping retrieval chunks, so the reader
 * can show each chunk exactly once and highlight the one a citation points to.
 */
export type ReaderChunk = {
  id: string;
  content: string;
  chunk_index: number;
  page_number: number | null;
  section: string | null;
};

export type Passage = { id: string; text: string };
export type ReaderBlock = { key: string; label: string | null; passages: Passage[] };

const PROBE = 40;
const MAX_OVERLAP = 1200;

/** Text of `next` that is not already at the end of `prev` (chunks overlap by ~200 chars). */
export function stripOverlap(prev: string, next: string): string {
  if (!prev || !next) return next;
  const probe = next.slice(0, Math.min(PROBE, Math.max(8, Math.floor(next.length / 2))));
  const tailStart = Math.max(0, prev.length - MAX_OVERLAP);
  let idx = prev.lastIndexOf(probe);
  while (idx >= tailStart) {
    const overlap = prev.length - idx;
    if (overlap <= next.length && next.startsWith(prev.slice(idx))) {
      return next.slice(overlap);
    }
    idx = idx > 0 ? prev.lastIndexOf(probe, idx - 1) : -1;
  }
  return `\n\n${next}`;
}

/** Group chunks by page (PDF) or section (DOCX) and remove the overlap between neighbours. */
export function buildReaderBlocks(chunks: ReaderChunk[]): ReaderBlock[] {
  const sorted = [...chunks].sort((a, b) => a.chunk_index - b.chunk_index);
  const blocks: ReaderBlock[] = [];
  let prev: ReaderChunk | null = null;
  for (const chunk of sorted) {
    const sameUnit =
      prev !== null && prev.page_number === chunk.page_number && (prev.section ?? null) === (chunk.section ?? null);
    let block = blocks[blocks.length - 1];
    if (!block || !sameUnit) {
      const label =
        chunk.page_number != null ? `Page ${chunk.page_number}` : chunk.section ? chunk.section : null;
      block = { key: `block-${blocks.length}`, label, passages: [] };
      blocks.push(block);
    }
    const text = sameUnit && prev ? stripOverlap(prev.content, chunk.content) : chunk.content;
    block.passages.push({ id: chunk.id, text: block.passages.length === 0 ? text.replace(/^\s+/, "") : text });
    prev = chunk;
  }
  return blocks;
}
