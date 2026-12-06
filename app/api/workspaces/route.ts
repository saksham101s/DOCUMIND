import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api";
import { requireDbUser } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { UserFacingError } from "@/lib/http";
import {
  cleanWorkspaceColor,
  cleanWorkspaceName,
  listWorkspaces,
  MAX_WORKSPACES,
  type Workspace,
} from "@/lib/workspaces";

export async function GET() {
  try {
    const user = await requireDbUser();
    return NextResponse.json({ workspaces: await listWorkspaces(user.id) });
  } catch (err) {
    return handleApiError(err, "Could not load workspaces. Try again.");
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireDbUser();
    const body = (await request.json().catch(() => ({}))) as { name?: unknown; color?: unknown };
    const name = cleanWorkspaceName(body.name);
    const color = cleanWorkspaceColor(body.color);

    const existing = await listWorkspaces(user.id);
    if (existing.length >= MAX_WORKSPACES) {
      throw new UserFacingError(`You can have at most ${MAX_WORKSPACES} workspaces.`, 400);
    }
    if (existing.some((w) => w.name.toLowerCase() === name.toLowerCase())) {
      throw new UserFacingError("You already have a workspace with that name.", 409);
    }

    const workspace = await queryOne<Workspace>(
      `INSERT INTO workspaces (user_id, name, color) VALUES ($1, $2, $3)
       RETURNING id, name, color, is_default, created_at`,
      [user.id, name, color],
    );
    return NextResponse.json({ workspace }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Could not create the workspace. Try again.");
  }
}
