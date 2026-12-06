"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import DocumentTable, { type DocumentSummary, type WorkspaceOption } from "@/components/DocumentTable";
import UploadDropzone, { type UploadDropzoneHandle } from "@/components/UploadDropzone";
import { Dialog } from "@/components/ui/Dialog";
import { Menu } from "@/components/ui/Menu";
import { WorkspaceDot } from "@/components/ui/WorkspaceDot";
import { buttonClass } from "@/components/ui/button";
import { AskIcon, MoreIcon, PencilIcon, TrashIcon, UploadIcon } from "@/components/ui/icons";
import AskBox from "./AskBox";
import NewWorkspaceDialog from "./NewWorkspaceDialog";
import { PageHeader } from "./PageHeader";
import RecentChatsList from "./RecentChatsList";
import { useDocuments } from "./useDocuments";

type ChatItem = {
  id: string;
  title: string | null;
  created_at: string;
  question_count: number;
  href: string;
  scopeLabel: string;
  scopeColor?: string;
};

type Props = {
  workspace: { id: string; name: string; color: string; is_default: boolean };
  workspaces: WorkspaceOption[];
  initialDocuments: DocumentSummary[];
  chats: ChatItem[];
};

export default function WorkspaceView({ workspace, workspaces, initialDocuments, chats }: Props) {
  const router = useRouter();
  const uploadRef = useRef<UploadDropzoneHandle>(null);
  const { documents, refresh } = useDocuments(workspace.id, initialDocuments);
  const [tab, setTab] = useState<"documents" | "chats">("documents");
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = documents.filter((d) => d.status === "ready").length;
  const pages = documents.reduce((n, d) => n + (d.page_count ?? 0), 0);

  const onUploaded = () => {
    refresh();
    router.refresh();
  };

  const deleteWorkspace = async () => {
    setError(null);
    const res = await fetch(`/api/workspaces/${workspace.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      setDeleting(false);
      setError((await res?.json().catch(() => ({})))?.error ?? "Could not delete the workspace.");
      return;
    }
    const data = await res.json();
    router.push(`/workspaces/${data.movedTo}`);
    router.refresh();
  };

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Workspaces" }, { label: workspace.name }]}
        actions={
          <>
            {ready > 0 && (
              <Link href={`/workspaces/${workspace.id}/chat`} className={buttonClass("ghost")}>
                <AskIcon size={14} /> Ask workspace
              </Link>
            )}
            <button type="button" onClick={() => uploadRef.current?.open()} className={buttonClass("primary")}>
              <UploadIcon size={14} /> Upload
            </button>
          </>
        }
      />
      <div className="mx-auto w-full max-w-[1040px] px-5 pb-16 pt-10 md:px-8">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2.5 text-[24px] font-semibold tracking-[-0.02em]">
              <WorkspaceDot color={workspace.color} className="size-2.5" />
              <span className="truncate">{workspace.name}</span>
            </h1>
            <p className="mt-1 text-[14px] text-fg-2">
              {documents.length} {documents.length === 1 ? "document" : "documents"}
              {pages > 0 && ` · ${pages} pages`}
              {workspace.is_default && " · Uploads land here unless you choose another workspace."}
            </p>
          </div>
          <Menu
            label="Workspace actions"
            trigger={<MoreIcon />}
            items={[
              { label: "Rename or recolour", icon: <PencilIcon size={14} />, onSelect: () => setEditing(true) },
              ...(workspace.is_default
                ? []
                : [{ separator: true as const }, { label: "Delete workspace", icon: <TrashIcon size={14} />, danger: true, onSelect: () => setDeleting(true) }]),
            ]}
          />
        </div>
        {error && <p role="alert" className="mt-3 text-[13px] text-bad">{error}</p>}

        <div className="mt-6">
          <AskBox
            targets={[{ label: workspace.name, href: `/workspaces/${workspace.id}/chat` }]}
            placeholder={`Ask across ${workspace.name}…`}
            disabledReason={ready === 0 ? "You can ask once a document in this workspace has finished indexing." : undefined}
          />
        </div>

        <div role="tablist" aria-label="Workspace sections" className="mt-8 flex gap-5 border-b border-line-soft text-[13px]">
          {(["documents", "chats"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              type="button"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`-mb-px cursor-pointer border-b py-2.5 transition-colors ${
                tab === t ? "border-fg text-fg" : "border-transparent text-fg-3 hover:text-fg-2"
              }`}
            >
              {t === "documents" ? `Documents ${documents.length || ""}` : `Chats ${chats.length || ""}`}
            </button>
          ))}
        </div>

        <div className="mt-5" role="tabpanel">
          <div className={tab === "documents" ? "space-y-4" : "hidden"}>
            <UploadDropzone ref={uploadRef} workspaceId={workspace.id} onUploaded={onUploaded} compact={documents.length > 0} />
            <DocumentTable documents={documents} workspaces={workspaces} onChanged={onUploaded} />
          </div>
          {tab === "chats" && <RecentChatsList chats={chats} />}
        </div>
      </div>

      <NewWorkspaceDialog
        open={editing}
        onClose={() => setEditing(false)}
        editing={{ id: workspace.id, name: workspace.name, color: workspace.color }}
      />
      <Dialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title={`Delete “${workspace.name}”?`}
        description="Its documents move to General, so nothing is lost. Chats about the whole workspace are deleted."
        footer={
          <>
            <button type="button" onClick={() => setDeleting(false)} className={buttonClass("ghost")}>
              Cancel
            </button>
            <button type="button" onClick={deleteWorkspace} className={buttonClass("danger")} data-autofocus>
              Delete workspace
            </button>
          </>
        }
      />
    </>
  );
}
