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
