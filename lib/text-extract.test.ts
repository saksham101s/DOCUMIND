import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { describe, expect, it } from "vitest";
import { extractText } from "./text-extract";

const fixture = (name: string) =>
  fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "__fixtures__", name));

describe("extractText", () => {
  it("reports no text for an image-only PDF (so OCR fallback triggers)", async () => {
    const result = await extractText(fixture("scanned.pdf"), "scanned.pdf");
    expect(result.text).toBe("");
    expect(result.pageCount).toBe(1);
  });

  it("extracts TXT as a single unpaged text", async () => {
    const result = await extractText(Buffer.from("Hello\nworld"), "a.txt");
    expect(result).toEqual({ text: "Hello\nworld", pages: null, pageCount: null });
  });
});

describe("extractText (DOCX sections)", () => {
  it("returns heading-delimited sections for citation locators", async () => {
    const result = await extractText(fixture("sections.docx"), "sections.docx");
    expect(result.sections?.map((s) => s.title)).toEqual([null, "Safety", "Equipment", "Shipping cutoffs"]);
    expect(result.sections?.[2]!.text).toContain("ZX-40");
    expect(result.text).toContain("Gate C");
    expect(result.pages).toBeNull();
  });
});
