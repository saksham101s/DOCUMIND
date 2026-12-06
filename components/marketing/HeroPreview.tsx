"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { LogoMark } from "@/components/ui/Logo";
import { WorkspaceDot } from "@/components/ui/WorkspaceDot";
import { linkCitationMarkers } from "@/components/ChatPanel";
import { useStreamedText } from "@/components/demo/DemoChat";
import { DOC_QUESTIONS, HANDBOOK } from "@/components/demo/demo-data";

const QA = DOC_QUESTIONS[0]!;

/** Product screenshot built from real UI pieces; the answer streams in once it's on screen. */
export default function HeroPreview() {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [highlight, setHighlight] = useState(false);
  const { text, thinking, done } = useStreamedText(QA.answer, visible, () => setTimeout(() => setHighlight(true), 250));

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting) {
        setTimeout(() => setVisible(true), 500);
        io.disconnect();
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const page2 = HANDBOOK.blocks[1]!;

  return (
    <div
      ref={ref}
      aria-label="Preview of DocuMind answering a question about a handbook"
      role="img"
      className="overflow-hidden rounded-xl border border-line bg-surface shadow-[0_40px_120px_rgba(0,0,0,0.55)]"
    >
      <div className="grid h-[420px] grid-cols-1 md:grid-cols-[190px_minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* sidebar */}
        <div className="hidden flex-col gap-0.5 border-r border-line-soft bg-bg-sunken p-3 text-[12px] text-fg-3 md:flex">
          <div className="mb-3 flex items-center gap-2 px-1.5 text-[12.5px] font-semibold text-fg">
            <LogoMark size={15} /> DocuMind
          </div>
          {["Home", "Ask all documents", "Recent chats"].map((l) => (
            <div key={l} className="rounded px-1.5 py-1">{l}</div>
          ))}
          <div className="mt-3 px-1.5 pb-1 text-[11px]">Workspaces</div>
          {[
            ["General", "gray"],
            ["Onboarding", "violet"],
            ["Thesis", "blue"],
          ].map(([n, c]) => (
            <div key={n} className={`flex items-center gap-2 rounded px-1.5 py-1 ${n === "Onboarding" ? "bg-surface-2 text-fg" : ""}`}>
              <WorkspaceDot color={c!} /> {n}
            </div>
          ))}
        </div>
        {/* document */}
        <div className="hidden min-w-0 flex-col border-r border-line-soft bg-bg-sunken md:flex">
          <div className="flex h-9 items-center border-b border-line-soft px-4 text-[11.5px] text-fg-3">northwind-handbook · Page 2</div>
          <div className="space-y-3 overflow-hidden px-5 py-4 text-[12.5px] leading-[1.7] text-fg-3">
            {page2.passages.map((p) => (
              <p key={p.id} className={`-mx-1 rounded-sm px-1 transition-colors duration-500 ${highlight && p.id === "h-leave" ? "passage-active text-fg" : ""}`}>
                {p.text}
              </p>
            ))}
          </div>
        </div>
        {/* chat */}
        <div className="flex min-w-0 flex-col">
          <div className="flex h-9 items-center border-b border-line-soft px-4 text-[11.5px] text-fg-3">New conversation</div>
          <div className="flex-1 space-y-5 overflow-hidden px-5 py-5">
            <div className="flex justify-end">
              <p className="rounded-2xl rounded-br-md border border-line bg-surface-2 px-3.5 py-2 text-[13px] text-fg">{QA.question}</p>
            </div>
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] text-fg-3">
                <span className="grid size-4 place-items-center rounded border border-line text-fg-2">
                  <LogoMark size={10} />
                </span>
                DocuMind
              </div>
              {thinking || !visible ? (
                <p className="flex items-center gap-2 text-[13px] text-fg-3">
                  <span className="size-1.5 animate-pulse-soft rounded-full bg-fg-2" /> Reading the document…
                </p>
              ) : (
                <div className="markdown-body text-[13.5px] text-fg/90">
                  <ReactMarkdown
                    components={{
                      a: ({ children }) => (
                        <span
                          className={`mx-0.5 inline-flex h-[17px] min-w-[17px] -translate-y-px items-center justify-center rounded border px-1 align-middle font-mono text-[10px] transition-colors duration-500 ${
                            highlight ? "border-fg-2 text-fg" : "border-line text-fg-2"
                          }`}
                        >
                          {children}
                        </span>
                      ),
                    }}
                  >
                    {linkCitationMarkers(text)}
                  </ReactMarkdown>
                </div>
              )}
              {done && (
                <div className="mt-3 animate-fade rounded-lg border border-line-soft px-3 py-2">
                  <p className="text-[12px] text-fg-2">
                    <span className="mr-2 font-mono text-fg-3">1</span>p. 2
                  </p>
                  <p className="truncate text-[11.5px] text-fg-3">{QA.citations[0]!.excerpt}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
