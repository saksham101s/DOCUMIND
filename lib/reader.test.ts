import { describe, expect, it } from "vitest";
import { chunkText } from "./chunking";
import { buildReaderBlocks, stripOverlap } from "./reader";

describe("stripOverlap", () => {
  it("removes the part of the next chunk that repeats the end of the previous one", () => {
    expect(stripOverlap("alpha beta gamma delta epsilon zeta eta theta iota kappa", "zeta eta theta iota kappa lambda mu")).toBe(
      " lambda mu",
    );
  });

  it("keeps the whole chunk (as a new paragraph) when nothing overlaps", () => {
    expect(stripOverlap("one two three", "completely different text here")).toBe("\n\ncompletely different text here");
  });
});

describe("buildReaderBlocks", () => {
  const text = Array.from({ length: 120 }, (_, i) => `Sentence number ${i} talks about topic ${i % 7}.`).join(" ");

  it("reconstructs the original text from overlapping chunks, each chunk once", () => {
    const chunks = chunkText(text, undefined, { chunkSize: 120, overlap: 30 }).map((c, i) => ({
      id: `c${i}`,
      content: c.content,
      chunk_index: c.chunkIndex,
      page_number: null,
      section: null,
    }));
    expect(chunks.length).toBeGreaterThan(3);
    const blocks = buildReaderBlocks(chunks);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.passages.map((p) => p.id)).toEqual(chunks.map((c) => c.id));
    expect(blocks[0]!.passages.map((p) => p.text).join("").replace(/\s+/g, " ")).toBe(text);
  });

  it("starts a new labelled block per page", () => {
    const blocks = buildReaderBlocks([
      { id: "a", content: "Page one text.", chunk_index: 0, page_number: 1, section: null },
      { id: "b", content: "Page two text.", chunk_index: 1, page_number: 2, section: null },
    ]);
    expect(blocks.map((b) => b.label)).toEqual(["Page 1", "Page 2"]);
  });

  it("labels DOCX sections", () => {
    const blocks = buildReaderBlocks([{ id: "a", content: "Body.", chunk_index: 0, page_number: null, section: "Leave policy" }]);
    expect(blocks[0]!.label).toBe("Leave policy");
  });
});
