import { NextResponse } from "next/server";
import { handleApiError, isUuid } from "@/lib/api";
import { requireDbUser } from "@/lib/auth";
import { query } from "@/lib/db";

/** List the user's chats for one document (?documentId=) or library chats (no param), newest first. */
export async function GET(request: Request) {
  try {
    const user = await requireDbUser();
    const documentId = new URL(request.url).searchParams.get("documentId");
    if (documentId !== null && !isUuid(documentId)) return NextResponse.json({ chats: [] });

    const chats = await query<{ id: string; title: string | null; created_at: string }>(
      `SELECT id, title, created_at FROM chats
       WHERE document_id IS NOT DISTINCT FROM $1::uuid AND user_id = $2
       ORDER BY created_at DESC LIMIT 50`,
      [documentId, user.id],
    );
    return NextResponse.json({ chats });
  } catch (err) {
    return handleApiError(err, "Could not load chats. Try again.");
  }
}
