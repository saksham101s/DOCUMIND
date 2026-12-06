import type { Metadata } from "next";
import { notFound } from "next/navigation";
import WorkspaceView from "@/components/app/WorkspaceView";
import { DOCUMENT_COLUMNS, type DocumentRow } from "@/app/api/documents/route";
import { isUuid } from "@/lib/api";
import { query } from "@/lib/db";
import { requirePageUser } from "@/lib/page-auth";
import { chatLink, recentChats } from "@/lib/recent-chats";
import { listWorkspaces } from "@/lib/workspaces";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const user = await requirePageUser();
  const ws = isUuid(id) ? (await listWorkspaces(user.id)).find((w) => w.id === id) : undefined;
  return { title: ws?.name ?? "Workspace" };
}

export default async function WorkspacePage({ params }: Props) {
  const user = await requirePageUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const workspaces = await listWorkspaces(user.id);
  const workspace = workspaces.find((w) => w.id === id);
  if (!workspace) notFound();

  const [documents, chats] = await Promise.all([
    query<DocumentRow>(
      `SELECT ${DOCUMENT_COLUMNS} FROM documents WHERE user_id = $1 AND workspace_id = $2 ORDER BY created_at DESC`,
      [user.id, id],
    ),
    recentChats(user.id, 100),
  ]);
  // Chats in this workspace: workspace chats + chats about its documents.
  const docIds = new Set(documents.map((d) => d.id));
  const wsChats = chats
    .filter((c) => c.workspace_id === id || (c.document_id && docIds.has(c.document_id)))
    .slice(0, 30)
    .map((c) => ({ id: c.id, title: c.title, created_at: c.created_at, question_count: c.question_count, ...chatLink(c) }));

  return (
    <WorkspaceView
      workspace={{ id: workspace.id, name: workspace.name, color: workspace.color, is_default: workspace.is_default }}
      workspaces={workspaces.map(({ id, name, color }) => ({ id, name, color }))}
      initialDocuments={documents}
      chats={wsChats}
    />
  );
}
