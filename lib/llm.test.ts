import { describe, expect, it } from "vitest";
import { parseCitations } from "./llm";

const chunks = [
  { id: "a", content: "Alpha text", chunk_index: 0, page_number: 1, similarity: 0.9 },
  { id: "b", content: "Beta ".repeat(60), chunk_index: 1, page_number: 4, similarity: 0.8 },
];

describe("parseCitations", () => {
  it("maps bracket numbers to chunks, deduped and in order", () => {
    const citations = parseCitations("See [2] and [1], again [2].", chunks);
    expect(citations.map((c) => c.chunk_id)).toEqual(["a", "b"]);
    expect(citations[1]!.page_number).toBe(4);
    expect(citations.map((c) => c.ref)).toEqual([1, 2]);
  });

  it("ignores out-of-range references and truncates long excerpts", () => {
    const citations = parseCitations("Bad [0] [3], good [2].", chunks);
    expect(citations).toHaveLength(1);
    expect(citations[0]!.excerpt.endsWith("…")).toBe(true);
    expect(citations[0]!.excerpt.length).toBe(201);
  });

  it("falls back to the top passages, marked inferred, when the model cites nothing", () => {
    const citations = parseCitations("Employees get 27 days.", chunks);
    expect(citations.map((c) => [c.ref, c.inferred])).toEqual([[1, true], [2, true]]);
  });

  it("adds no fallback sources to a 'not in the document' answer", () => {
    expect(parseCitations("The document does not mention a dress code.", chunks)).toEqual([]);
    expect(parseCitations("", chunks)).toEqual([]);
  });
});

import { buildContextBlock, parseSseDeltas, splitTranscribedPages } from "./llm";

describe("parseSseDeltas", () => {
  it("extracts content deltas, ignores comments, detects [DONE]", () => {
    const buf =
      ': OPENROUTER PROCESSING\n' +
      'data: {"choices":[{"delta":{"content":"Hel"}}]}\n' +
      'data: {"choices":[{"delta":{"content":"lo"}}]}\n' +
      'data: [DONE]\n' +
      'data: {"choi';
    const { deltas, rest, done } = parseSseDeltas(buf);
    expect(deltas.join("")).toBe("Hello");
    expect(done).toBe(true);
    expect(rest).toBe('data: {"choi');
  });

  it("throws a user-facing error for mid-stream provider errors", () => {
    expect(() => parseSseDeltas('data: {"error":{"message":"overloaded"}}\n')).toThrow(/failed mid-answer/);
  });
});

describe("splitTranscribedPages", () => {
  it("splits OCR output into pages by marker, keeping gaps", () => {
    const pages = splitTranscribedPages("=== PAGE 1 ===\nIntro\n=== PAGE 3 ===\nEnd\n");
    expect(pages).toEqual(["Intro", "", "End"]);
  });

  it("treats unmarked text as one page", () => {
    expect(splitTranscribedPages("just text")).toEqual(["just text"]);
    expect(splitTranscribedPages("   ")).toEqual([]);
  });
});

describe("buildContextBlock", () => {
  it("labels excerpts with numbers and pages, without internal ids", () => {
    const block = buildContextBlock(chunks);
    expect(block).toContain("[1] (page: 1)");
    expect(block).toContain("[2] (page: 4)");
    expect(block).not.toContain("chunk_id");
  });
});
