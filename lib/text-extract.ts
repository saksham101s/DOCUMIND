import mammoth from "mammoth";
import type { Section } from "./chunking";

export type ExtractedDocument = {
  text: string;
  pages: string[] | null;
  pageCount: number | null;
  /** Heading-delimited sections (DOCX), used as citation locators. */
  sections?: Section[] | null;
};

const ALLOWED_TYPES = {
  pdf: ["application/pdf"],
  txt: ["text/plain"],
  docx: [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
} as const;

export function getExtension(filename: string): "pdf" | "txt" | "docx" | null {
  const ext = filename.split(".").pop()?.toLowerCase();
  if (ext === "pdf" || ext === "txt" || ext === "docx") return ext;
  return null;
}

export function isAllowedFile(filename: string, mimeType: string): boolean {
  const ext = getExtension(filename);
  if (!ext) return false;
  const allowed = ALLOWED_TYPES[ext] as readonly string[];
  return allowed.includes(mimeType) || mimeType === "application/octet-stream";
}

/**
 * Check the file's leading bytes match its extension (a renamed binary
 * shouldn't reach the parsers). TXT: no NUL bytes in the first 8KB.
 */
export function hasValidSignature(buffer: Buffer, filename: string): boolean {
  switch (getExtension(filename)) {
    case "pdf":
      return buffer.subarray(0, 1024).includes("%PDF-");
    case "docx":
      return buffer.length > 4 && buffer.readUInt32BE(0) === 0x504b0304; // "PK\x03\x04" (zip)
    case "txt":
      return !buffer.subarray(0, 8192).includes(0);
    default:
      return false;
  }
}

/** Extract plain text (and page splits when available) from uploaded bytes. */
export async function extractText(
  buffer: Buffer,
  filename: string,
): Promise<ExtractedDocument> {
  const ext = getExtension(filename);
  if (!ext) {
    throw new Error("Unsupported file type. Upload a PDF, TXT, or DOCX file.");
  }

  switch (ext) {
    case "txt":
      return extractTxt(buffer);
    case "docx":
      return extractDocx(buffer);
    case "pdf":
      return extractPdf(buffer);
  }
}

async function extractTxt(buffer: Buffer): Promise<ExtractedDocument> {
  const text = buffer.toString("utf-8");
  return { text, pages: null, pageCount: null };
}

async function extractDocx(buffer: Buffer): Promise<ExtractedDocument> {
  const { value: html } = await mammoth.convertToHtml({ buffer });
  const sections = sectionsFromHtml(html);
  const text = sections.map((sec) => (sec.title ? `${sec.title}\n\n${sec.text}` : sec.text)).join("\n\n").trim();
  return { text, pages: null, pageCount: null, sections: sections.length > 1 ? sections : null };
}

/**
 * Split mammoth's HTML at h1–h3 headings into sections of plain text.
 * Each section's text starts with its heading so the heading is searchable.
 */
export function sectionsFromHtml(html: string): Section[] {
  const sections: Section[] = [];
  let current: Section = { title: null, text: "" };
  const blocks = html.match(/<(h[1-6]|p|li|tr|td|th|pre|blockquote)[^>]*>[\s\S]*?<\/\1>/g) ?? [];
  for (const block of blocks) {
    const tag = block.slice(1, 3).toLowerCase();
    const text = decodeEntities(block.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (/^h[1-3]$/.test(tag)) {
      if (current.text.trim() || current.title) sections.push(current);
      current = { title: text.slice(0, 200), text: `${text}\n\n` };
    } else {
      current.text += `${text}\n\n`;
    }
  }
  if (current.text.trim()) sections.push(current);
  return sections.map((sec) => ({ ...sec, text: sec.text.trim() })).filter((sec) => sec.text);
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

async function extractPdf(buffer: Buffer): Promise<ExtractedDocument> {
  // Dynamically import pdf-parse (supports both v2 class API and v1 legacy function API)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- pdf-parse v1/v2 export shapes differ
  const pdfModule = (await import("pdf-parse")) as any;
  const PDFParseClass =
    pdfModule.PDFParse ||
    pdfModule.default?.PDFParse ||
    pdfModule.default ||
    pdfModule;

  // v2.x Class-based API (new PDFParse({ data }))
  if (
    typeof PDFParseClass === "function" &&
    PDFParseClass.prototype?.getText
  ) {
    const uint8Array = new Uint8Array(buffer);
    const parser = new PDFParseClass({ data: uint8Array });
    try {
      const textResult = await parser.getText();
      const fullText = (textResult.text || "").trim();
      // Keep blank pages as "" so array index + 1 stays the real page number
      // (chunkByPages skips empty pages itself).
      const pageParts =
        textResult.pages?.map((p: { text?: string }) => (p.text || "").trim()) ||
        null;

      return {
        // Build text from the pages: v2's `text` also contains "-- 1 of N --"
        // separators, which would make an image-only PDF look like it has text.
        text: pageParts ? pageParts.join("\n\n").trim() : fullText,
        pages: pageParts,
        pageCount: textResult.total || pageParts?.length || null,
      };
    } finally {
      if (typeof parser.destroy === "function") {
        await parser.destroy();
      }
    }
  }

  // v1.x Legacy Function API (pdfParse(buffer))
  if (typeof PDFParseClass === "function") {
    const data = await PDFParseClass(buffer);
    const fullText = (data.text as string || "").trim();
    const pageParts = fullText.includes("\f")
      ? fullText.split("\f").map((p) => p.trim())
      : null;

    return {
      text: fullText,
      pages: pageParts,
      pageCount: data.numpages ?? pageParts?.length ?? null,
    };
  }

  throw new Error(
    "PDF text extraction failed: Invalid pdf-parse library export.",
  );
}
