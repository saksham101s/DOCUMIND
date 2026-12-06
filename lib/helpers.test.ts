import { afterEach, describe, expect, it, vi } from "vitest";
import { isUuid } from "./api";
import { fetchWithRetry, publicErrorMessage, UserFacingError } from "./http";
import { positiveInt } from "./limits";
import { parseSseEvents } from "./sse";
import { hasValidSignature } from "./text-extract";

describe("fetchWithRetry", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("retries 429/5xx then returns the success", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("busy", { status: 429 }))
      .mockResolvedValueOnce(new Response("oops", { status: 503 }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await fetchWithRetry("https://x", {}, { baseDelayMs: 1 });
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not retry client errors", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("bad", { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await fetchWithRetry("https://x", {}, { baseDelayMs: 1 });
    expect(res.status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives up after the retry budget", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response("down", { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await fetchWithRetry("https://x", {}, { retries: 2, baseDelayMs: 1 });
    expect(res.status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe("publicErrorMessage", () => {
  it("only exposes UserFacingError messages", () => {
    expect(publicErrorMessage(new UserFacingError("friendly"), "generic")).toBe("friendly");
    expect(publicErrorMessage(new Error("Voyage 500: {secret body}"), "generic")).toBe("generic");
  });
});

describe("isUuid", () => {
  it("accepts UUIDs only", () => {
    expect(isUuid("0b6a4b3e-2f1d-4c5a-9e8f-1a2b3c4d5e6f")).toBe(true);
    expect(isUuid("1; DROP TABLE users")).toBe(false);
    expect(isUuid(undefined)).toBe(false);
  });
});

describe("positiveInt", () => {
  it("falls back on invalid values", () => {
    expect(positiveInt("50", 10)).toBe(50);
    expect(positiveInt("0", 10)).toBe(10);
    expect(positiveInt("abc", 10)).toBe(10);
    expect(positiveInt(undefined, 10)).toBe(10);
  });
});

describe("parseSseEvents", () => {
  it("parses complete events and keeps the partial tail", () => {
    const { events, rest } = parseSseEvents(
      'event: token\ndata: {"text":"Hi"}\n\nevent: done\ndata: {"chatId":"c1"}\n\nevent: tok',
    );
    expect(events).toEqual([
      { event: "token", data: { text: "Hi" } },
      { event: "done", data: { chatId: "c1" } },
    ]);
    expect(rest).toBe("event: tok");
  });
});

describe("hasValidSignature", () => {
  it("checks magic bytes per extension", () => {
    expect(hasValidSignature(Buffer.from("%PDF-1.7\n..."), "a.pdf")).toBe(true);
    expect(hasValidSignature(Buffer.from("MZ\x90\x00binary"), "a.pdf")).toBe(false);
    expect(hasValidSignature(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0]), "a.docx")).toBe(true);
    expect(hasValidSignature(Buffer.from("plain text"), "a.docx")).toBe(false);
    expect(hasValidSignature(Buffer.from("hello\nworld"), "a.txt")).toBe(true);
    expect(hasValidSignature(Buffer.from([0x68, 0x00, 0x69]), "a.txt")).toBe(false);
  });
});
