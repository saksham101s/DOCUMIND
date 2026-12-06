"use client";

import Link from "next/link";
import { useRef, useSyncExternalStore } from "react";
import DocumentTable, { type DocumentSummary } from "@/components/DocumentTable";
import UploadDropzone, { type UploadDropzoneHandle } from "@/components/UploadDropzone";
import { WorkspaceDot } from "@/components/ui/WorkspaceDot";
import { buttonClass } from "@/components/ui/button";
import { CheckIcon, CloseIcon, UploadIcon } from "@/components/ui/icons";
import { DEMO_SEEN_KEY, GET_STARTED_DISMISSED_KEY, useLocalFlag } from "@/lib/local-flag";
import AskBox from "./AskBox";
import { shortDate } from "@/components/ChatPanel";
import { useDocuments } from "./useDocuments";

export type HomeWorkspace = { id: string; name: string; color: string; is_default: boolean; ready_count: number };
export type HomeChat = {
  id: string;
  title: string | null;
  created_at: string;
  href: string;
  scopeLabel: string;
  scopeColor?: string;
};

type Props = {
  userName: string;
  workspaces: HomeWorkspace[];
  recentChats: HomeChat[];
  questionsAsked: number;
  initialDocuments: DocumentSummary[];
};

function greeting(): string {
  const h = new Date().getHours();
  return h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
const noop = () => () => {};

export default function HomeView({ userName, workspaces, recentChats, questionsAsked, initialDocuments }: Props) {
  const general = workspaces.find((w) => w.is_default) ?? workspaces[0];
  const uploadRef = useRef<UploadDropzoneHandle>(null);
  const { documents, refresh } = useDocuments(undefined, initialDocuments);
  const hello = useSyncExternalStore(noop, greeting, () => "Welcome back");
  const [demoSeen] = useLocalFlag(DEMO_SEEN_KEY);
  const [dismissed, setDismissed] = useLocalFlag(GET_STARTED_DISMISSED_KEY);

  const readyTotal = documents.filter((d) => d.status === "ready").length;
  const steps = [
    {
      done: workspaces.length > 1,
      title: "Create a workspace",
      body: "Group related documents, like a course or a client.",
      action: (
        <button type="button" className={buttonClass("secondary", "sm")} onClick={() => window.dispatchEvent(new Event("documind:new-workspace"))}>
          Create
        </button>
      ),
    },
    {
      done: documents.length > 0,
      title: "Upload a document",
      body: "PDF, Word or text. Indexing takes a few seconds.",
      action: (
        <button type="button" className={buttonClass("secondary", "sm")} onClick={() => uploadRef.current?.open()}>
          Upload
        </button>
      ),
    },
    {
      done: questionsAsked > 0,
      title: "Ask your first question",
      body: "Every answer links back to the passage it came from.",
      action: readyTotal ? (
        <Link href="/chat" className={buttonClass("secondary", "sm")}>
          Ask
        </Link>
      ) : null,
    },
    {
      done: demoSeen,
      title: "Take the 2-minute tour",
      body: "A guided demo with a sample handbook.",
      action: (
        <Link href="/demo" className={buttonClass("secondary", "sm")}>
          Open demo
        </Link>
      ),
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const showChecklist = !dismissed && doneCount < steps.length;

  const askTargets = [
    { label: "All documents", href: "/chat" },
    ...workspaces.filter((w) => w.ready_count > 0).map((w) => ({ label: w.name, href: `/workspaces/${w.id}/chat`, color: w.color })),
  ];

  return (
    <div className="mx-auto w-full max-w-[1040px] px-5 pb-16 pt-10 md:px-8">
      <h1 className="text-[26px] font-semibold tracking-[-0.025em]">
        {hello}, {userName}
      </h1>
      <p className="mt-1 text-[14px] text-fg-2">
        {documents.length === 0
          ? "Upload a document to get started, or take the tour first."
          : `${readyTotal} of ${documents.length} ${documents.length === 1 ? "document is" : "documents are"} ready for questions.`}
      </p>

      <div className="mt-6">
        <AskBox
          targets={askTargets}
          placeholder="Ask a question about your documents…"
          disabledReason={readyTotal === 0 ? "You can ask once a document has finished indexing." : undefined}
        />
      </div>

      {showChecklist && (
        <section aria-labelledby="get-started" className="mt-8 animate-enter rounded-xl border border-line-soft bg-surface">
          <div className="flex items-center justify-between border-b border-line-soft px-4 py-3">
            <h2 id="get-started" className="text-[14px] font-medium">
              Get started <span className="ml-1.5 text-fg-3">{doneCount} of {steps.length}</span>
            </h2>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Hide checklist"
              className="grid size-7 cursor-pointer place-items-center rounded-md text-fg-3 hover:bg-surface-2 hover:text-fg"
            >
              <CloseIcon size={14} />
            </button>
          </div>
          <div className="h-0.5 bg-line-soft">
            <div className="h-full bg-fg-2 transition-[width] duration-500" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
          </div>
          <ol className="divide-y divide-line-soft">
            {steps.map((s) => (
              <li key={s.title} className="flex items-center gap-3 px-4 py-3">
                <span
                  className={`grid size-[18px] shrink-0 place-items-center rounded-full border transition-colors ${
                    s.done ? "border-fg bg-fg text-bg" : "border-line"
                  }`}
                >
                  {s.done && <CheckIcon size={11} strokeWidth={2.4} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`text-[14px] ${s.done ? "text-fg-3 line-through decoration-fg-3/50" : "text-fg"}`}>{s.title}</p>
                  {!s.done && <p className="text-[12.5px] text-fg-3">{s.body}</p>}
                </div>
                {!s.done && s.action}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="mt-10" aria-labelledby="recent-docs">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="recent-docs" className="text-[14px] font-medium">
            Recent documents
          </h2>
          <button type="button" onClick={() => uploadRef.current?.open()} className={buttonClass("ghost", "sm")}>
            <UploadIcon size={14} /> Upload{general ? ` to ${general.name}` : ""}
          </button>
        </div>
        <div className={documents.length ? "hidden" : ""}>
          <UploadDropzone ref={uploadRef} workspaceId={general?.id} onUploaded={refresh} />
        </div>
        <DocumentTable
          documents={documents.slice(0, 6)}
          workspaces={workspaces}
          showWorkspace
          onChanged={refresh}
        />
      </section>

      {recentChats.length > 0 && (
        <section className="mt-10" aria-labelledby="recent-chats">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="recent-chats" className="text-[14px] font-medium">
              Recent chats
            </h2>
            <Link href="/chats" className={buttonClass("ghost", "sm")}>
              View all
            </Link>
          </div>
          <ul className="divide-y divide-line-soft overflow-hidden rounded-xl border border-line-soft">
            {recentChats.map((c) => (
              <li key={c.id}>
                <Link href={c.href} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface">
                  <span className="min-w-0 flex-1 truncate text-[14px] text-fg">{c.title || "Untitled"}</span>
                  <span className="hidden items-center gap-1.5 text-[12.5px] text-fg-3 sm:inline-flex">
                    {c.scopeColor && <WorkspaceDot color={c.scopeColor} />}
                    {c.scopeLabel}
                  </span>
                  <span className="w-16 shrink-0 text-right text-[12.5px] text-fg-3">{shortDate(c.created_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
