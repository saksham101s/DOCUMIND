import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ChatPanel from "@/components/ChatPanel";
import { EmptyNotice } from "@/components/app/EmptyNotice";
import { PageHeader } from "@/components/app/PageHeader";
import { isUuid } from "@/lib/api";
import { requirePageUser } from "@/lib/page-auth";
import { listWorkspaces } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Ask workspace" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string; chat?: string }> };

/** Workspace chat: questions answered from every ready document in one workspace. */
export default async function WorkspaceChatPage({ params, searchParams }: Props) {
  const user = await requirePageUser();
  const { id } = await params;
  const { q, chat } = await searchParams;
  if (!isUuid(id)) notFound();
  const workspace = (await listWorkspaces(user.id)).find((w) => w.id === id);
  if (!workspace) notFound();

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        crumbs={[
          { label: "Workspaces" },
          { label: workspace.name, href: `/workspaces/${id}` },
          { label: "Ask" },
        ]}
        actions={
          <span className="text-[12.5px] text-fg-3">
            {workspace.ready_count} ready {workspace.ready_count === 1 ? "document" : "documents"}
          </span>
        }
      />
      {workspace.ready_count === 0 ? (
        <EmptyNotice
          title="No ready documents in this workspace"
          body="Upload a document here and wait until it shows Ready. Then you can ask across the whole workspace."
          action={{ label: `Open ${workspace.name}`, href: `/workspaces/${id}` }}
        />
      ) : (
        <div className="min-h-0 flex-1">
          <ChatPanel
            scope={{ kind: "workspace", workspaceId: id, name: workspace.name }}
            initialQuestion={typeof q === "string" ? q.slice(0, 4000) : null}
            initialChatId={isUuid(chat) ? chat : null}
          />
        </div>
      )}
    </div>
  );
}
