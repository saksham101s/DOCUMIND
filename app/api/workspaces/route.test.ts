import { beforeEach, describe, expect, it, vi } from "vitest";

const MINE = "11111111-1111-4111-8111-111111111111";
const GENERAL = "22222222-2222-4222-8222-222222222222";
const THEIRS = "33333333-3333-4333-8333-333333333333";

const mocks = vi.hoisted(() => ({
  user: { id: "user-1" } as { id: string } | null,
  query: vi.fn(),
  queryOne: vi.fn(),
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

const collection = await import("./route");
const item = await import("./[id]/route");

const ws = (id: string, name: string, is_default = false) => ({ id, name, color: "gray", is_default, created_at: "" });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user = { id: "user-1" };
  mocks.queryOne.mockImplementation(async (sql: string, params: unknown[]) => {
    if (sql.includes("WHERE user_id = $1 AND is_default")) return ws(GENERAL, "General", true);
    if (sql.includes("WHERE id = $1 AND user_id = $2"))
      return params[1] === "user-1" ? (params[0] === MINE ? ws(MINE, "Thesis") : params[0] === GENERAL ? ws(GENERAL, "General", true) : null) : null;
    if (sql.includes("INSERT INTO workspaces")) return ws("new", String(params[1]));
    return null;
  });
  mocks.query.mockImplementation(async (sql: string) =>
    sql.includes("FROM workspaces w LEFT JOIN documents")
      ? [
          { ...ws(GENERAL, "General", true), document_count: "2", ready_count: "1" },
          { ...ws(MINE, "Thesis"), document_count: "0", ready_count: "0" },
        ]
      : [],
  );
});

const post = (body: unknown) =>
  collection.POST(new Request("http://x/api/workspaces", { method: "POST", body: JSON.stringify(body) }));

describe("/api/workspaces", () => {
  it("401s when signed out", async () => {
    mocks.user = null;
    expect((await collection.GET()).status).toBe(401);
  });

  it("lists workspaces with numeric counts, General first", async () => {
    const data = await (await collection.GET()).json();
    expect(data.workspaces.map((w: { name: string }) => w.name)).toEqual(["General", "Thesis"]);
    expect(data.workspaces[0].document_count).toBe(2);
  });

  it("creates a workspace with a cleaned name and a safe colour", async () => {
    const res = await post({ name: "  Client   A ", color: "javascript:alert(1)" });
    expect(res.status).toBe(201);
    const insert = mocks.queryOne.mock.calls.find(([sql]) => String(sql).includes("INSERT INTO workspaces"));
    expect(insert?.[1]).toEqual(["user-1", "Client A", "gray"]);
  });

  it("rejects empty and duplicate names", async () => {
    expect((await post({ name: "   " })).status).toBe(400);
    expect((await post({ name: "thesis" })).status).toBe(409);
  });
});

describe("/api/workspaces/[id]", () => {
  it("404s on someone else's workspace (IDOR) for rename and delete", async () => {
    const patch = await item.PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify({ name: "x" }) }), ctx(THEIRS));
    expect(patch.status).toBe(404);
    expect((await item.DELETE(new Request("http://x"), ctx(THEIRS))).status).toBe(404);
    expect(mocks.query).not.toHaveBeenCalledWith(expect.stringContaining("DELETE FROM workspaces"), expect.anything());
  });

  it("refuses to delete General", async () => {
    const res = await item.DELETE(new Request("http://x"), ctx(GENERAL));
    expect(res.status).toBe(400);
  });

  it("moves documents to General before deleting a workspace", async () => {
    const res = await item.DELETE(new Request("http://x"), ctx(MINE));
    expect(await res.json()).toEqual({ ok: true, movedTo: GENERAL });
    const sqls = mocks.query.mock.calls.map(([sql]) => String(sql));
    const move = sqls.findIndex((s) => s.includes("UPDATE documents SET workspace_id"));
    const del = sqls.findIndex((s) => s.includes("DELETE FROM workspaces"));
    expect(move).toBeGreaterThanOrEqual(0);
    expect(del).toBeGreaterThan(move);
    expect(mocks.query.mock.calls[move]![1]).toEqual([GENERAL, MINE, "user-1"]);
  });
});
