import { NextResponse } from "next/server";
import { handleApiError, isUuid } from "@/lib/api";
import { requireDbUser } from "@/lib/auth";
import { query } from "@/lib/db";

type RouteContext = { params: Promise<{ id: string }> };

/** List the user's chats for one document, newest first. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await requireDbUser();
    const { id } = await context.params;
    if (!isUuid(id)) return NextResponse.json({ chats: [] });

    const chats = await query<{ id: string; title: string | null; created_at: string }>(
      `SELECT id, title, created_at FROM chats
       WHERE document_id = $1 AND user_id = $2
       ORDER BY created_at DESC LIMIT 50`,
      [id, user.id],
    );
    return NextResponse.json({ chats });
  } catch (err) {
    return handleApiError(err, "Could not load chats. Try again.");
  }
}
