import { NextResponse } from "next/server";
import { handleApiError, isUuid } from "@/lib/api";
import { requireDbUser } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { UserFacingError } from "@/lib/http";
import {
  cleanWorkspaceColor,
  cleanWorkspaceName,
  ensureDefaultWorkspace,
  ownedWorkspace,
  type Workspace,
} from "@/lib/workspaces";

type RouteContext = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "Workspace not found." }, { status: 404 });

/** Rename and/or recolour a workspace. */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireDbUser();
    const { id } = await context.params;
    if (!isUuid(id)) return notFound();
    const current = await ownedWorkspace(id, user.id);
    if (!current) return notFound();

    const body = (await request.json().catch(() => ({}))) as { name?: unknown; color?: unknown };
    const name = body.name === undefined ? current.name : cleanWorkspaceName(body.name);
    const color = body.color === undefined ? current.color : cleanWorkspaceColor(body.color);

    if (name.toLowerCase() !== current.name.toLowerCase()) {
      const clash = await queryOne(
        `SELECT id FROM workspaces WHERE user_id = $1 AND lower(name) = lower($2) AND id <> $3`,
        [user.id, name, id],
      );
      if (clash) throw new UserFacingError("You already have a workspace with that name.", 409);
    }

    const workspace = await queryOne<Workspace>(
      `UPDATE workspaces SET name = $3, color = $4 WHERE id = $1 AND user_id = $2
       RETURNING id, name, color, is_default, created_at`,
      [id, user.id, name, color],
    );
    return NextResponse.json({ workspace });
  } catch (err) {
    return handleApiError(err, "Could not update the workspace. Try again.");
  }
}

/** Delete a workspace: its documents move to General, its workspace chats are removed. */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const user = await requireDbUser();
    const { id } = await context.params;
    if (!isUuid(id)) return notFound();
    const workspace = await ownedWorkspace(id, user.id);
    if (!workspace) return notFound();
    if (workspace.is_default) {
      throw new UserFacingError("General is your default workspace and can't be deleted.", 400);
    }

    const general = await ensureDefaultWorkspace(user.id);
    await query(`UPDATE documents SET workspace_id = $1 WHERE workspace_id = $2 AND user_id = $3`, [
      general.id,
      id,
      user.id,
    ]);
    await query(`DELETE FROM workspaces WHERE id = $1 AND user_id = $2`, [id, user.id]);
    return NextResponse.json({ ok: true, movedTo: general.id });
  } catch (err) {
    return handleApiError(err, "Could not delete the workspace. Try again.");
  }
}
