"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Menu, type MenuItem } from "@/components/ui/Menu";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { WorkspaceDot } from "@/components/ui/WorkspaceDot";
import { buttonClass } from "@/components/ui/button";
import { FileIcon, MoreIcon, MoveIcon, RetryIcon, TrashIcon, ExternalIcon } from "@/components/ui/icons";
import { shortDate } from "./ChatPanel";

export type DocumentSummary = {
  id: string;
  filename: string;
  status: string;
  page_count: number | null;
  error_message: string | null;
  summary?: string | null;
  workspace_id?: string | null;
  created_at: string;
};

export type WorkspaceOption = { id: string; name: string; color: string };

type Props = {
  documents: DocumentSummary[];
  workspaces: WorkspaceOption[];
  /** Show which workspace each document is in (Home); hidden inside a workspace. */
  showWorkspace?: boolean;
  onChanged: () => void;
  emptyState?: React.ReactNode;
};

/** Documents as a table: name + AI summary, status, size, date, and a row menu. */
export default function DocumentTable({ documents, workspaces, showWorkspace = false, onChanged, emptyState }: Props) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<DocumentSummary | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wsById = new Map(workspaces.map((w) => [w.id, w]));

  const act = async (id: string, request: () => Promise<Response>, fallback: string) => {
    setBusy(id);
    setError(null);
    try {
      const res = await request();
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? fallback);
      onChanged();
      router.refresh(); // sidebar counts
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    const doc = confirming;
    setConfirming(null);
    if (doc) await act(doc.id, () => fetch(`/api/documents/${doc.id}`, { method: "DELETE" }), "Could not delete the document.");
  };

  if (documents.length === 0) return <>{emptyState ?? null}</>;

  return (
    <div>
      {error && (
        <p role="alert" className="mb-3 animate-fade rounded-lg border border-bad/25 bg-bad/10 px-3 py-2 text-[13px] text-bad">
          {error}
        </p>
      )}
      <div className="overflow-hidden rounded-xl border border-line-soft">
        <div className="hidden grid-cols-[minmax(0,1fr)_110px_110px_80px_36px] items-center gap-4 border-b border-line-soft bg-surface/60 px-4 py-2 text-[12px] text-fg-3 md:grid">
          <span>Name</span>
          <span>Status</span>
          <span>Size</span>
          <span>Added</span>
          <span />
        </div>
        <ul>
          {documents.map((doc) => {
            const ready = doc.status === "ready";
            const ws = doc.workspace_id ? wsById.get(doc.workspace_id) : undefined;
            const ext = doc.filename.split(".").pop()?.toUpperCase() ?? "DOC";
            const moveTargets = workspaces.filter((w) => w.id !== doc.workspace_id);
            const items: MenuItem[] = [
              ...(ready
                ? [
                    { label: "Open", icon: <FileIcon size={14} />, onSelect: () => router.push(`/documents/${doc.id}`) },
                    {
                      label: "Download original",
                      icon: <ExternalIcon size={14} />,
                      onSelect: () => window.open(`/api/documents/${doc.id}/file`, "_blank", "noopener"),
                    },
                  ]
                : []),
              ...(doc.status === "error" || ready
                ? [
                    {
                      label: ready ? "Re-index" : "Retry indexing",
                      icon: <RetryIcon size={14} />,
                      onSelect: () =>
                        act(doc.id, () => fetch(`/api/documents/${doc.id}/reprocess`, { method: "POST" }), "Retry failed."),
                    },
                  ]
                : []),
              ...(moveTargets.length
                ? ([{ separator: true }, { heading: "Move to" }] as MenuItem[]).concat(
                    moveTargets.map((w) => ({
                      label: w.name,
                      icon: <MoveIcon size={14} />,
                      onSelect: () =>
                        act(
                          doc.id,
                          () =>
                            fetch(`/api/documents/${doc.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ workspaceId: w.id }),
                            }),
                          "Could not move the document.",
                        ),
                    })),
                  )
                : []),
              { separator: true },
              { label: "Delete", icon: <TrashIcon size={14} />, danger: true, onSelect: () => setConfirming(doc) },
            ];

            const name = (
              <span className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 grid h-[22px] w-9 shrink-0 place-items-center rounded border border-line font-mono text-[9.5px] text-fg-2">
                  {ext.slice(0, 4)}
                </span>
                <span className="min-w-0">
                  <span className={`block truncate text-[14px] ${ready ? "text-fg" : "text-fg-2"}`}>{doc.filename}</span>
                  <span className="block truncate text-[12.5px] text-fg-3">
                    {doc.status === "error"
                      ? doc.error_message || "Indexing failed."
                      : doc.summary
                        ? doc.summary
                        : ready
                          ? "Ready for questions."
                          : "Reading and indexing… this takes a few seconds per page."}
                  </span>
                  {showWorkspace && ws && (
                    <span className="mt-1 inline-flex items-center gap-1.5 text-[12px] text-fg-3">
                      <WorkspaceDot color={ws.color} /> {ws.name}
                    </span>
                  )}
                </span>
              </span>
            );

            return (
              <li
                key={doc.id}
                data-testid="document-row"
                className={`group grid grid-cols-[minmax(0,1fr)_36px] items-center gap-4 border-b border-line-soft px-4 py-3 transition-colors last:border-b-0 md:grid-cols-[minmax(0,1fr)_110px_110px_80px_36px] ${
                  ready ? "hover:bg-surface" : ""
                } ${busy === doc.id ? "opacity-50" : ""}`}
              >
                {ready ? (
                  <Link href={`/documents/${doc.id}`} className="min-w-0 rounded-md">
                    {name}
                  </Link>
                ) : (
                  name
                )}
                <span className="hidden md:block">
                  <StatusBadge status={doc.status} />
                </span>
                <span className="hidden text-[13px] text-fg-3 md:block">
                  {doc.page_count ? `${doc.page_count} ${doc.page_count === 1 ? "page" : "pages"}` : "—"}
                </span>
                <span className="hidden text-[13px] text-fg-3 md:block">{shortDate(doc.created_at)}</span>
                <Menu label={`Actions for ${doc.filename}`} trigger={<MoreIcon />} items={items} />
              </li>
            );
          })}
        </ul>
      </div>

      <Dialog
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        title="Delete this document?"
        description={
          confirming
            ? `“${confirming.filename}” and every chat about it will be removed. This can't be undone.`
            : undefined
        }
        footer={
          <>
            <button type="button" onClick={() => setConfirming(null)} className={buttonClass("ghost")}>
              Cancel
            </button>
            <button type="button" onClick={remove} className={buttonClass("danger")} data-autofocus>
              Delete document
            </button>
          </>
        }
      />
    </div>
  );
}
