import { beforeEach, describe, expect, it, vi } from "vitest";

const DOC = "11111111-1111-4111-8111-111111111111";
const MY_CHAT = "22222222-2222-4222-8222-222222222222";
const OTHER_CHAT = "33333333-3333-4333-8333-333333333333";
const MY_WS = "55555555-5555-4555-8555-555555555555";
const OTHER_WS = "66666666-6666-4666-8666-666666666666";

const mocks = vi.hoisted(() => ({
  user: { id: "user-1", clerk_user_id: "clerk-1", email: "a@b.c" } as { id: string } | null,
  query: vi.fn(),
  queryOne: vi.fn(),
  retrieveChunks: vi.fn(),
  streamGroundedAnswer: vi.fn(),
  rewriteQuery: vi.fn(),
  libraryReady: true,
}));

vi.mock("@/lib/auth", async () => {
  class AuthError extends Error {}
  return {
    AuthError,
    requireDbUser: vi.fn(async () => {
      if (!mocks.user) throw new AuthError("Sign in to continue.");
      return mocks.user;
    }),
  };
});
vi.mock("@/lib/db", () => ({ query: mocks.query, queryOne: mocks.queryOne }));
vi.mock("@/lib/limits", () => ({ assertCanAsk: vi.fn(async () => {}) }));
vi.mock("@/lib/retrieval", () => ({ retrieveChunks: mocks.retrieveChunks }));
vi.mock("@/lib/llm", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/llm")>()),
  streamGroundedAnswer: mocks.streamGroundedAnswer,
  rewriteQuery: mocks.rewriteQuery,
}));

const { GET, POST } = await import("./route");

/** queryOne fake: the user owns DOC and MY_CHAT only. */
function fakeDb() {
  mocks.queryOne.mockImplementation(async (sql: string, params: unknown[]) => {
    if (sql.includes("JOIN workspaces")) return params[0] === MY_WS && params[1] === "user-1" ? { id: DOC } : null;
    if (sql.includes("FROM documents WHERE user_id")) return mocks.libraryReady ? { id: DOC } : null;
    if (sql.includes("FROM documents")) return params[0] === DOC && params[1] === "user-1" ? { id: DOC } : null;
    if (sql.includes("FROM chats WHERE id"))
      return params[0] === MY_CHAT && params[1] === DOC && params[2] === null && params[3] === "user-1"
        ? { id: MY_CHAT }
        : null;
    if (sql.includes("INSERT INTO chats")) return { id: "new-chat" };
    return null;
  });
  mocks.query.mockResolvedValue([]);
}

const post = (body: unknown) =>
  POST(new Request("http://x/api/chat", { method: "POST", body: JSON.stringify(body) }));

const chunk = { id: "c1", content: "text", chunk_index: 0, page_number: 2, similarity: 0.9 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user = { id: "user-1" };
  mocks.libraryReady = true;
  fakeDb();
  mocks.rewriteQuery.mockImplementation(async (q: string) => q);
  mocks.retrieveChunks.mockResolvedValue([chunk]);
});

describe("POST /api/chat", () => {
  it("401s when signed out", async () => {
    mocks.user = null;
    expect((await post({ documentId: DOC, message: "hi" })).status).toBe(401);
  });

  it("400s on invalid input", async () => {
    expect((await post({ documentId: "not-a-uuid", message: "hi" })).status).toBe(400);
    expect((await post({ documentId: DOC, message: "   " })).status).toBe(400);
    expect((await post({ documentId: DOC, message: "x".repeat(4001) })).status).toBe(400);
  });

  it("404s on someone else's document", async () => {
    const res = await post({ documentId: "44444444-4444-4444-8444-444444444444", message: "hi" });
    expect(res.status).toBe(404);
  });

  it("404s on a chat the user does not own (IDOR) without calling the model", async () => {
    const res = await post({ documentId: DOC, message: "hi", chatId: OTHER_CHAT });
    expect(res.status).toBe(404);
    expect(mocks.retrieveChunks).not.toHaveBeenCalled();
    expect(mocks.streamGroundedAnswer).not.toHaveBeenCalled();
  });

  it("streams tokens and saves question + answer together", async () => {
    mocks.streamGroundedAnswer.mockImplementation(async ({ onToken }: { onToken: (t: string) => void }) => {
      onToken("Answer [1]");
      return { content: "Answer [1]", citations: [{ ref: 1, chunk_id: "c1", page_number: 2, excerpt: "text" }], aborted: false };
    });
    const res = await post({ documentId: DOC, message: "What?" });
    const body = await res.text();
    expect(body).toContain('event: token\ndata: {"text":"Answer [1]"}');
    expect(body).toContain('"chatId":"new-chat"');

    const insert = mocks.query.mock.calls.find(([sql]) => String(sql).includes("INSERT INTO messages"));
    expect(insert?.[0]).toMatch(/'user'[\s\S]*'assistant'/);
    expect(insert?.[1]).toEqual(["new-chat", "What?", "Answer [1]", expect.any(String)]);
  });

  it("saves nothing (no orphan question, no empty chat) when generation fails", async () => {
    mocks.streamGroundedAnswer.mockRejectedValue(new Error("upstream exploded with secret details"));
    const res = await post({ documentId: DOC, message: "What?" });
    const body = await res.text();
    expect(body).toContain("event: error");
    expect(body).not.toContain("secret details");
    expect(mocks.query.mock.calls.some(([sql]) => String(sql).includes("INSERT INTO messages"))).toBe(false);
    expect(mocks.queryOne.mock.calls.some(([sql]) => String(sql).includes("INSERT INTO chats"))).toBe(false);
  });

  it("passes history and uses the rewritten query for retrieval on follow-ups", async () => {
    mocks.query.mockImplementation(async (sql: string) =>
      sql.includes("FROM messages")
        ? [
            { role: "user", content: "Who wrote it?" },
            { role: "assistant", content: "Jane." },
          ]
        : [],
    );
    mocks.rewriteQuery.mockResolvedValue("When was Jane born?");
    mocks.streamGroundedAnswer.mockResolvedValue({ content: "1980 [1]", citations: [], aborted: false });

    await (await post({ documentId: DOC, message: "When was she born?", chatId: MY_CHAT })).text();
    expect(mocks.retrieveChunks).toHaveBeenCalledWith({ documentId: DOC }, "When was Jane born?", 5, expect.anything());
    expect(mocks.streamGroundedAnswer.mock.calls[0]![0].history).toHaveLength(2);
  });
});

describe("POST /api/chat — library (all documents)", () => {
  it("searches across the user's documents and creates a library chat", async () => {
    mocks.streamGroundedAnswer.mockResolvedValue({ content: "Answer [1]", citations: [], aborted: false });
    const res = await post({ message: "What do my documents say?" });
    await res.text();
    expect(mocks.retrieveChunks).toHaveBeenCalledWith({ userId: "user-1" }, "What do my documents say?", 6, expect.anything());
    expect(mocks.streamGroundedAnswer.mock.calls[0]![0].multiDocument).toBe(true);
    const insertChat = mocks.queryOne.mock.calls.find(([sql]) => String(sql).includes("INSERT INTO chats"));
    expect(insertChat?.[1]).toEqual(["user-1", null, null, "What do my documents say?"]);
  });

  it("404s when the user has no ready documents", async () => {
    mocks.libraryReady = false;
    const res = await post({ message: "Anything?" });
    expect(res.status).toBe(404);
    expect(mocks.retrieveChunks).not.toHaveBeenCalled();
  });

  it("will not continue a document chat as a library chat", async () => {
    const res = await post({ message: "hi", chatId: MY_CHAT });
    expect(res.status).toBe(404);
  });
});

describe("POST /api/chat — workspace", () => {
  it("searches only the workspace and saves a workspace chat", async () => {
    mocks.streamGroundedAnswer.mockResolvedValue({ content: "Answer [1]", citations: [], aborted: false });
    const res = await post({ workspaceId: MY_WS, message: "What is in this workspace?" });
    await res.text();
    expect(mocks.retrieveChunks).toHaveBeenCalledWith({ workspaceId: MY_WS }, "What is in this workspace?", 6, expect.anything());
    expect(mocks.streamGroundedAnswer.mock.calls[0]![0].multiDocument).toBe(true);
    const insertChat = mocks.queryOne.mock.calls.find(([sql]) => String(sql).includes("INSERT INTO chats"));
    expect(insertChat?.[1]).toEqual(["user-1", null, MY_WS, "What is in this workspace?"]);
  });

  it("404s on someone else's workspace without searching", async () => {
    const res = await post({ workspaceId: OTHER_WS, message: "hi" });
    expect(res.status).toBe(404);
    expect(mocks.retrieveChunks).not.toHaveBeenCalled();
  });

  it("400s on a malformed workspaceId", async () => {
    expect((await post({ workspaceId: "nope", message: "hi" })).status).toBe(400);
  });

  it("will not continue a document chat as a workspace chat", async () => {
    expect((await post({ workspaceId: MY_WS, message: "hi", chatId: MY_CHAT })).status).toBe(404);
  });
});

describe("GET /api/chat", () => {
  it("404s on a chat the user does not own (IDOR)", async () => {
    const res = await GET(new Request(`http://x/api/chat?documentId=${DOC}&chatId=${OTHER_CHAT}`));
    expect(res.status).toBe(404);
  });

  it("returns empty history when there is no chat yet", async () => {
    const res = await GET(new Request(`http://x/api/chat?documentId=${DOC}`));
    expect(await res.json()).toEqual({ chatId: null, messages: [] });
  });
});
