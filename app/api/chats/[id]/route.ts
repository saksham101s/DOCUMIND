import { NextResponse } from "next/server";
import { handleApiError, isUuid } from "@/lib/api";
import { requireDbUser } from "@/lib/auth";
import { queryOne } from "@/lib/db";

type RouteContext = { params: Promise<{ id: string }> };

/** Delete one of the user's chats (its messages cascade). */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const user = await requireDbUser();
    const { id } = await context.params;
    const deleted = isUuid(id)
      ? await queryOne(`DELETE FROM chats WHERE id = $1 AND user_id = $2 RETURNING id`, [id, user.id])
      : null;
    if (!deleted) return NextResponse.json({ error: "Chat not found." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, "Could not delete that chat. Try again.");
  }
}
