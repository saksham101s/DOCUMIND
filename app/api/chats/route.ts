import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api";
import { requireDbUser } from "@/lib/auth";
import { parseChatScope, scopeColumns } from "@/lib/chat-scope";
import { query } from "@/lib/db";
import { recentChats } from "@/lib/recent-chats";

/**
 * ?all=1 → the user's recent chats in every scope (with names), for the Recent chats page.
 * Otherwise chats for one scope: ?documentId=, ?workspaceId=, or neither (library).
 */
export async function GET(request: Request) {
  try {
    const user = await requireDbUser();
    const params = new URL(request.url).searchParams;

    if (params.get("all") === "1") {
      const limit = Math.min(Math.max(Number(params.get("limit")) || 50, 1), 100);
      const chats = await recentChats(user.id, limit);
      return NextResponse.json({ chats });
    }

    const scope = parseChatScope(params.get("documentId"), params.get("workspaceId"));
    if (!scope) return NextResponse.json({ chats: [] });
    const [documentId, workspaceId] = scopeColumns(scope);
    const chats = await query<{ id: string; title: string | null; created_at: string }>(
      `SELECT id, title, created_at FROM chats
       WHERE document_id IS NOT DISTINCT FROM $1::uuid AND workspace_id IS NOT DISTINCT FROM $2::uuid
         AND user_id = $3
       ORDER BY created_at DESC LIMIT 50`,
      [documentId, workspaceId, user.id],
    );
    return NextResponse.json({ chats });
  } catch (err) {
    return handleApiError(err, "Could not load chats. Try again.");
  }
}
