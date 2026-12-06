/** Approximate tokens as characters (OpenAI rule-of-thumb: ~4 chars per token). */
export const CHARS_PER_TOKEN = 4;

export type TextChunk = {
  content: string;
  chunkIndex: number;
  pageNumber: number | null;
  /** Heading title for unpaged formats (DOCX). */
  section: string | null;
};

export type Section = { title: string | null; text: string };

export type ChunkOptions = {
  /** Target chunk size in tokens (default 500). */
  chunkSize?: number;
  /** Overlap between consecutive chunks in tokens (default 50). */
  overlap?: number;
};

/**
 * Split document text into overlapping chunks sized for embedding + retrieval.
 * Page boundaries are preserved when `pages` is provided (one string per page);
 * otherwise section boundaries when `sections` is provided.
 */
export function chunkText(
  text: string,
  pages?: string[],
  options: ChunkOptions = {},
  sections?: Section[],
): TextChunk[] {
  const maxChars = (options.chunkSize ?? 500) * CHARS_PER_TOKEN;
  const overlapChars = (options.overlap ?? 50) * CHARS_PER_TOKEN;

  const units: { text: string; pageNumber: number | null; section: string | null }[] =
    pages && pages.length > 0
      ? pages.map((p, i) => ({ text: p, pageNumber: i + 1, section: null }))
      : sections && sections.length > 0
        ? sections.map((sec) => ({ text: sec.text, pageNumber: null, section: sec.title }))
        : [{ text, pageNumber: null, section: null }];

  const chunks: TextChunk[] = [];
  for (const unit of units) {
    for (const content of splitWindow(unit.text.trim(), maxChars, overlapChars)) {
      chunks.push({ content, chunkIndex: chunks.length, pageNumber: unit.pageNumber, section: unit.section });
    }
  }
  return chunks;
}

/** Sliding window over one unit of text, breaking at natural boundaries. */
function splitWindow(text: string, maxChars: number, overlapChars: number): string[] {
  if (!text) return [];
  const out: string[] = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + maxChars, text.length);

    // Prefer breaking at paragraph or sentence boundaries inside the window.
    if (end < text.length) {
      const breakAt = findBreakPoint(text.slice(start, end));
      if (breakAt > maxChars * 0.5) end = start + breakAt;
    }

    const content = text.slice(start, end).trim();
    if (content) out.push(content);

    if (end >= text.length) break;
    start = Math.max(end - overlapChars, start + 1);
  }
  return out;
}

/** Pick the latest natural break (paragraph, line, sentence, word) in a window. */
function findBreakPoint(window: string): number {
  const candidates = [
    window.lastIndexOf("\n\n"),
    window.lastIndexOf("\n"),
    window.lastIndexOf(". "),
    window.lastIndexOf(" "),
  ];
  return Math.max(...candidates);
}
