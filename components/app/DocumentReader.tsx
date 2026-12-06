"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ChatPanel, { type Citation } from "@/components/ChatPanel";
import { ExternalIcon, PanelIcon } from "@/components/ui/icons";
import type { ReaderBlock } from "@/lib/reader";

type Props = {
  document: {
    id: string;
    filename: string;
    pageCount: number | null;
    summary: string | null;
    suggestedQuestions: string[] | null;
  };
  blocks: ReaderBlock[];
  truncated: boolean;
  initialQuestion: string | null;
  initialChatId: string | null;
};

/** Split view: the document's text on the left, chat on the right. Citations jump to their passage. */
export default function DocumentReader({ document, blocks, truncated, initialQuestion, initialChatId }: Props) {
  const [active, setActive] = useState<string | null>(null);
  const [showText, setShowText] = useState(true);
  const [mobileTab, setMobileTab] = useState<"chat" | "document">("chat");
  const textRef = useRef<HTMLDivElement>(null);
  const name = document.filename.replace(/\.[^.]+$/, "");

  const focusPassage = useCallback((chunkId: string) => {
    setShowText(true);
    setMobileTab("document");
    setActive(null);
    // Re-set on the next frame so the highlight animation replays for the same passage.
    requestAnimationFrame(() => setActive(chunkId));
  }, []);

  useEffect(() => {
    if (!active) return;
    const el = textRef.current?.querySelector<HTMLElement>(`[data-chunk="${active}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [active]);

  const onCitation = useCallback((c: Citation) => focusPassage(c.chunk_id), [focusPassage]);

  return (
    <div className="flex h-full flex-col">
      {/* Mobile switcher */}
      <div className="flex shrink-0 gap-1 border-b border-line-soft p-1.5 lg:hidden" role="tablist">
        {(["chat", "document"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={mobileTab === t}
            onClick={() => setMobileTab(t)}
            className={`h-8 flex-1 cursor-pointer rounded-md text-[13px] transition-colors ${
              mobileTab === t ? "bg-surface-2 text-fg" : "text-fg-3"
            }`}
          >
            {t === "chat" ? "Chat" : "Document"}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Document text */}
        <section
          aria-label="Document text"
          className={`min-h-0 flex-col border-r border-line-soft bg-bg-sunken ${
            mobileTab === "document" ? "flex w-full" : "hidden"
          } ${showText ? "lg:flex lg:w-[46%] lg:max-w-[760px]" : "lg:hidden"}`}
        >
          <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-line-soft px-4">
            <p className="truncate text-[13px] text-fg-2">
              {name}
              {document.pageCount ? <span className="text-fg-3"> · {document.pageCount} pages</span> : null}
            </p>
            <a
              href={`/api/documents/${document.id}/file`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 text-[12.5px] text-fg-3 transition-colors hover:text-fg"
            >
              Original <ExternalIcon size={12} />
            </a>
          </div>
          <div ref={textRef} className="min-h-0 flex-1 overflow-y-auto px-6 py-6 md:px-9">
            <article className="mx-auto max-w-[62ch] text-[14px] leading-[1.75] text-fg-2">
              {blocks.map((block) => (
                <div key={block.key} className="mb-7">
                  {block.label && (
                    <p className="sticky top-0 -mx-2 mb-2 bg-bg-sunken/95 px-2 py-1 text-[11.5px] font-medium text-fg-3 backdrop-blur">
                      {block.label}
                    </p>
                  )}
                  <p className="whitespace-pre-wrap">
                    {block.passages.map((p) => (
                      <span
                        key={p.id}
                        data-chunk={p.id}
                        className={`rounded-sm transition-colors duration-300 ${active === p.id ? "passage-active text-fg" : ""}`}
                      >
                        {p.text}
                      </span>
                    ))}
                  </p>
                </div>
              ))}
              {truncated && (
                <p className="rounded-lg border border-line-soft p-3 text-[13px] text-fg-3">
                  This preview shows the first part of a long document. Questions still search all of it, and the original file
                  has everything.
                </p>
              )}
            </article>
          </div>
        </section>

        {/* Chat */}
        <section aria-label="Chat" className={`min-h-0 min-w-0 flex-1 flex-col ${mobileTab === "chat" ? "flex" : "hidden lg:flex"}`}>
          <div className="min-h-0 flex-1">
            <ChatPanel
              scope={{ kind: "document", documentId: document.id, name }}
              summary={document.summary}
              suggestedQuestions={document.suggestedQuestions}
              initialQuestion={initialQuestion}
              initialChatId={initialChatId}
              toolbarExtra={
                <button
                  type="button"
                  onClick={() => setShowText((s) => !s)}
                  title={showText ? "Hide document text" : "Show document text"}
                  aria-label={showText ? "Hide document text" : "Show document text"}
                  aria-pressed={showText}
                  className="hidden size-7 cursor-pointer place-items-center rounded-md text-fg-3 transition-colors hover:bg-surface-2 hover:text-fg lg:grid"
                >
                  <PanelIcon size={15} />
                </button>
              }
              onCitationSelect={onCitation}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
