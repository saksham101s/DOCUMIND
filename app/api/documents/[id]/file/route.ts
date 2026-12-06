import { NextResponse } from "next/server";
import { handleApiError, isUuid } from "@/lib/api";
import { requireDbUser } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { signedDocumentUrl } from "@/lib/storage";

type RouteContext = { params: Promise<{ id: string }> };

/** Redirect to a short-lived signed URL for the original file (?page=N jumps in PDF viewers). */
export async function GET(request: Request, context: RouteContext) {
  try {
    const user = await requireDbUser();
    const { id } = await context.params;
    const notFound = NextResponse.json({ error: "File not found." }, { status: 404 });
    if (!isUuid(id)) return notFound;

    const owned = await queryOne(`SELECT id FROM documents WHERE id = $1 AND user_id = $2`, [id, user.id]);
    if (!owned) return notFound;

    const url = await signedDocumentUrl(user.id, id);
    if (!url) return notFound;

    const page = Number(new URL(request.url).searchParams.get("page"));
    const target = Number.isInteger(page) && page > 0 ? `${url}#page=${page}` : url;
    return NextResponse.redirect(target, 302);
  } catch (err) {
    return handleApiError(err, "Could not open the file. Try again.");
  }
}
