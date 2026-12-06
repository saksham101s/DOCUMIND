import { describe, expect, it } from "vitest";
import { chunkText } from "./chunking";
import { quotaExhausted } from "./http";
import { buildContextBlock, needsRewrite, parseCitations, parseSummaryJson, rateLimitMessage } from "./llm";
import { serializeError } from "./log";
import { sectionsFromHtml } from "./text-extract";

describe("sectionsFromHtml (DOCX)", () => {
  it("splits at h1-h3 headings and keeps the heading in the text", () => {
    const html =
      "<p>Preamble text.</p><h1>Leave policy</h1><p>27 days &amp; carry-over.</p><ul><li>Item one</li></ul>" +
      "<h2>Expenses</h2><p>Submit within 45 days.</p><h4>Minor heading</h4><p>Still expenses.</p>";
    const sections = sectionsFromHtml(html);
    expect(sections.map((s) => s.title)).toEqual([null, "Leave policy", "Expenses"]);
    expect(sections[1]!.text).toContain("27 days & carry-over.");
    expect(sections[1]!.text).toContain("Item one");
    expect(sections[2]!.text).toContain("Still expenses.");
    expect(sections[2]!.text.startsWith("Expenses")).toBe(true);
  });
});

describe("chunkText with sections", () => {
  it("labels chunks with their section and no page", () => {
    const chunks = chunkText("", undefined, { chunkSize: 500, overlap: 0 }, [
      { title: "Intro", text: "Intro text." },
      { title: "Details", text: "Detail text." },
    ]);
    expect(chunks.map((c) => [c.section, c.pageNumber, c.chunkIndex])).toEqual([
      ["Intro", null, 0],
      ["Details", null, 1],
    ]);
  });

  it("pages take precedence over sections", () => {
    const chunks = chunkText("", ["Page one."], {}, [{ title: "S", text: "x" }]);
    expect(chunks[0]!.pageNumber).toBe(1);
    expect(chunks[0]!.section).toBeNull();
  });
});

describe("needsRewrite", () => {
  const history = [
    { role: "user" as const, content: "Who founded it?" },
    { role: "assistant" as const, content: "Amara." },
  ];
  it("skips without history or for standalone questions", () => {
    expect(needsRewrite("Where was Amara Okafor born?", [])).toBe(false);
    expect(needsRewrite("What is the hotel cap in tier-one cities?", history)).toBe(false);
  });
  it("rewrites short or referential follow-ups", () => {
    expect(needsRewrite("and why?", history)).toBe(true);
    expect(needsRewrite("Where was she born and raised?", history)).toBe(true);
    expect(needsRewrite("What about the expense rules for travel?", history)).toBe(true);
  });
});

describe("parseSummaryJson", () => {
  it("accepts JSON wrapped in prose / code fences and caps questions", () => {
    const raw = 'Here:\n```json\n{"summary":"A handbook.","questions":["a?","b?","c?","d?","e?", 3]}\n```';
    expect(parseSummaryJson(raw)).toEqual({ summary: "A handbook.", questions: ["a?", "b?", "c?", "d?"] });
  });
  it("returns null for junk", () => {
    expect(parseSummaryJson("no json here")).toBeNull();
    expect(parseSummaryJson('{"questions":["x"]}')).toBeNull();
  });
});

describe("OpenRouter rate limits", () => {
  it("distinguishes the daily cap from the per-minute limit", () => {
    expect(rateLimitMessage(new Headers({ "x-ratelimit-limit": "50", "x-ratelimit-remaining": "0" }))).toMatch(/Today's free AI quota/);
    expect(rateLimitMessage(new Headers({ "x-ratelimit-limit": "20", "x-ratelimit-remaining": "0" }))).toMatch(/20 requests per minute/);
    expect(rateLimitMessage(new Headers())).toMatch(/busy/);
  });

  it("does not retry a 429 whose quota resets far in the future", () => {
    const later = String(Date.now() + 6 * 3600_000);
    const soon = String(Date.now() + 5_000);
    const res = (reset: string) =>
      new Response("", { status: 429, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": reset } });
    expect(quotaExhausted(res(later))).toBe(true);
    expect(quotaExhausted(res(soon))).toBe(false);
    expect(quotaExhausted(new Response("", { status: 503 }))).toBe(false);
  });
});

describe("library citations", () => {
  const chunks = [
    { id: "a", content: "Alpha", chunk_index: 0, page_number: null, section: "Leave", document_id: "d1", filename: "handbook.docx", similarity: 0.9 },
    { id: "b", content: "Beta", chunk_index: 0, page_number: 3, document_id: "d2", filename: "specs.pdf", similarity: 0.8 },
  ];
  it("labels excerpts with document, page and section", () => {
    const block = buildContextBlock(chunks, true);
    expect(block).toContain("[1] (document: handbook.docx, section: Leave)");
    expect(block).toContain("[2] (document: specs.pdf, page: 3)");
    expect(buildContextBlock(chunks)).not.toContain("document:");
  });
  it("citations carry the document they came from", () => {
    const [c1, c2] = parseCitations("x [1] y [2]", chunks);
    expect(c1).toMatchObject({ ref: 1, section: "Leave", document_id: "d1", filename: "handbook.docx" });
    expect(c2).toMatchObject({ ref: 2, page_number: 3, document_id: "d2" });
  });
});

describe("serializeError", () => {
  it("keeps name/message and trims the stack", () => {
    const out = serializeError(new TypeError("boom"))!;
    expect(out.name).toBe("TypeError");
    expect(out.message).toBe("boom");
    expect(String(out.stack).split("\n").length).toBeLessThanOrEqual(6);
    expect(serializeError("plain")).toEqual({ message: "plain" });
  });
});
