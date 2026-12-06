"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { LogoMark } from "@/components/ui/Logo";
import { ArrowUpIcon } from "@/components/ui/icons";
import { linkCitationMarkers } from "@/components/ChatPanel";
import type { DemoAnswer, DemoCitation } from "./demo-data";

export type DemoTurn = { id: number; answer: DemoAnswer };

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Reveal `text` a few characters at a time once `start` is true, like a streamed answer. */
export function useStreamedText(text: string, start: boolean, onDone?: () => void, instant = false) {
  const [shown, setShown] = useState(instant ? text.length : 0);
  const [thinking, setThinking] = useState(!instant);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });

  useEffect(() => {
    if (!start || instant) return;
    if (prefersReducedMotion()) {
      queueMicrotask(() => {
        setThinking(false);
        setShown(text.length);
        doneRef.current?.();
      });
      return;
    }
    let i = 0;
    let interval: ReturnType<typeof setInterval> | undefined;
    const delay = setTimeout(() => {
      setThinking(false);
      interval = setInterval(() => {
        i = Math.min(text.length, i + 3 + Math.floor(Math.random() * 4));
        setShown(i);
        if (i >= text.length) {
          clearInterval(interval);
          doneRef.current?.();
        }
      }, 22);
    }, 650);
    return () => {
      clearTimeout(delay);
      if (interval) clearInterval(interval);
    };
  }, [text, start, instant]);

  return { text: text.slice(0, shown), thinking: start && thinking, done: shown >= text.length };
}

function Answer({
  turn,
  onCitation,
  onDone,
  multi,
  instant,
}: {
  turn: DemoTurn;
  instant: boolean;
  onCitation: (c: DemoCitation) => void;
  onDone: () => void;
  multi: boolean;
}) {
  const { text, thinking, done } = useStreamedText(turn.answer.answer, true, onDone, instant);
  const [open, setOpen] = useState<number | null>(null);

  const pick = (c: DemoCitation) => {
    setOpen((o) => (o === c.ref ? null : c.ref));
    onCitation(c);
  };

  return (
    <div className="animate-enter">
      <div className="flex justify-end">
        <p className="max-w-[85%] rounded-2xl rounded-br-md border border-line bg-surface-2 px-4 py-2.5 text-[14px] text-fg">
          {turn.answer.question}
        </p>
      </div>
      <div className="mt-6">
        <div className="mb-2 flex items-center gap-2 text-[12px] text-fg-3">
          <span className="grid size-5 place-items-center rounded-md border border-line bg-surface text-fg-2">
            <LogoMark size={12} />
          </span>
          DocuMind
        </div>
        {turn.answer.understoodAs && !thinking && (
          <p className="mb-2 animate-fade text-[12.5px] text-fg-3">
            Searched for: <span className="text-fg-2">“{turn.answer.understoodAs}”</span>
          </p>
        )}
        {thinking ? (
          <p className="flex items-center gap-2 text-[14px] text-fg-3">
            <span className="size-1.5 animate-pulse-soft rounded-full bg-fg-2" />
            {multi ? "Searching 2 documents…" : "Reading the document…"}
          </p>
        ) : (
          <div className="markdown-body text-[14.5px] text-fg/90">
            <ReactMarkdown
              components={{
                a: ({ href, children }) => {
                  const ref = href?.startsWith("#cite-") ? Number(href.slice(6)) : null;
                  const c = turn.answer.citations.find((x) => x.ref === ref);
                  if (!c) return <span>{children}</span>;
                  return (
                    <button
                      type="button"
                      onClick={() => pick(c)}
                      aria-label={`Source ${c.ref}: ${c.locator}`}
                      className="mx-0.5 inline-flex h-[18px] min-w-[18px] -translate-y-px cursor-pointer items-center justify-center rounded border border-line bg-surface-2 px-1 align-middle font-mono text-[10.5px] text-fg-2 transition-colors hover:border-fg-3 hover:text-fg"
                    >
                      {c.ref}
                    </button>
                  );
                },
              }}
            >
              {linkCitationMarkers(text)}
            </ReactMarkdown>
            {!done && <span aria-hidden="true" className="ml-0.5 inline-block h-4 w-[2px] translate-y-[3px] animate-caret bg-fg-2" />}
          </div>
        )}
        {done && (
          <div className="mt-4 animate-fade">
            <p className="mb-1.5 text-[12px] text-fg-3">Sources</p>
            <ul className="overflow-hidden rounded-lg border border-line-soft">
              {turn.answer.citations.map((c) => (
                <li key={c.ref} className="border-b border-line-soft last:border-b-0">
                  <button
                    type="button"
                    onClick={() => pick(c)}
                    className={`flex w-full cursor-pointer items-start gap-3 px-3 py-2 text-left transition-colors hover:bg-surface ${open === c.ref ? "bg-surface" : ""}`}
                  >
                    <span className="mt-px font-mono text-[11px] text-fg-3">{c.ref}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] text-fg-2">{c.locator}</span>
                      <span className={`block text-[12.5px] leading-relaxed text-fg-3 ${open === c.ref ? "" : "truncate"}`}>{c.excerpt}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/** A chat column that plays scripted answers. Suggestions are the only way to ask. */
export default function DemoChat({
  turns,
  suggestions,
  onAsk,
  onCitation,
  onAnswerDone,
  finished,
  multi = false,
  placeholder,
  emptyTitle,
}: {
  turns: DemoTurn[];
  suggestions: DemoAnswer[];
  onAsk: (a: DemoAnswer) => void;
  onCitation: (c: DemoCitation) => void;
  onAnswerDone: (id: number) => void;
  /** Turns already played; shown in full instead of streaming again. */
  finished: number[];
  multi?: boolean;
  placeholder: string;
  emptyTitle: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [lastLen, setLastLen] = useState(turns.length);
  if (turns.length !== lastLen) {
    setLastLen(turns.length);
    if (turns.length > lastLen) setBusy(true);
  }

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new MutationObserver(() => {
      el.scrollTop = el.scrollHeight;
    });
    observer.observe(el, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[640px] space-y-8 px-5 py-6">
          {turns.length === 0 && (
            <div className="animate-enter pt-2">
              <h3 className="text-[18px] font-semibold tracking-[-0.015em]">{emptyTitle}</h3>
              <p className="mt-1 text-[13.5px] text-fg-2">Pick a question below. In the real app you type your own.</p>
            </div>
          )}
          {turns.map((t) => (
            <Answer
              key={t.id}
              turn={t}
              multi={multi}
              instant={finished.includes(t.id)}
              onCitation={onCitation}
              onDone={() => {
                setBusy(false);
                onAnswerDone(t.id);
              }}
            />
          ))}
        </div>
      </div>
      <div className="shrink-0 px-4 pb-4">
        {suggestions.length > 0 && !busy && (
          <div className="mx-auto mb-2 flex max-w-[640px] animate-fade flex-wrap gap-1.5">
            {suggestions.map((s) => (
              <button
                key={s.question}
                type="button"
                onClick={() => onAsk(s)}
                className="cursor-pointer rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] text-fg-2 transition-colors hover:border-fg-3 hover:text-fg"
              >
                {s.question}
              </button>
            ))}
          </div>
        )}
        <div className="mx-auto flex max-w-[640px] items-center gap-2 rounded-xl border border-line bg-surface p-2 opacity-80">
          <span className="flex-1 px-2 text-[14px] text-fg-3">{placeholder}</span>
          <span className="grid size-9 place-items-center rounded-lg bg-accent/30 text-accent-fg">
            <ArrowUpIcon size={16} />
          </span>
        </div>
      </div>
    </div>
  );
}
