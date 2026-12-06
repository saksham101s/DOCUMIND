"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Show, SignUpButton } from "@clerk/nextjs";
import { Logo } from "@/components/ui/Logo";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { WorkspaceDot } from "@/components/ui/WorkspaceDot";
import { buttonClass } from "@/components/ui/button";
import { ArrowRightIcon, CheckIcon, UploadIcon } from "@/components/ui/icons";
import { DEMO_SEEN_KEY, useLocalFlag } from "@/lib/local-flag";
import DemoChat, { type DemoTurn } from "./DemoChat";
import {
  CHECKLIST,
  DOC_QUESTIONS,
  FOLLOW_UP,
  HANDBOOK,
  WORKSPACE_QUESTION,
  type DemoAnswer,
  type DemoCitation,
  type DemoDoc,
} from "./demo-data";

const STEPS = [
  {
    title: "Upload into a workspace",
    todo: "Click the upload area to add two sample files to an “Onboarding” workspace.",
    behind:
      "Each file is checked, stored privately, then read in the background: text is extracted (with OCR for scans), split into ~500-token passages by page or heading, and embedded for search. A short summary is written when it's ready.",
  },
  {
    title: "Ask a question",
    todo: "Pick any question about the handbook. The answer streams in, with numbered sources.",
    behind:
      "Your question is matched two ways at once: by meaning (vector search) and by exact words (full-text). The best passages are re-ranked, and the model may answer only from them.",
  },
  {
    title: "Check the source",
    todo: "Click a number like [1] in the answer, or a row under Sources. The document scrolls to the passage and highlights it.",
    behind:
      "Every citation points at the exact passage the model was given, so you can verify a claim in one click instead of trusting it.",
  },
  {
    title: "Ask a follow-up",
    todo: "Ask “How many of those can I carry over?”. DocuMind knows “those” means your leave days.",
    behind:
      "Short follow-ups are rewritten into a standalone question using the conversation so far, then searched like any other question.",
  },
  {
    title: "Ask the whole workspace",
    todo: "Ask one question across both documents. Each fact names the file it came from.",
    behind:
      "Workspace chat searches every ready document in the workspace at once, then cites across them, so you don't have to know which file has the answer.",
  },
];

type UploadPhase = "idle" | "uploading" | "indexing" | "ready";

export default function DemoExperience() {
  const [, setDemoSeen] = useLocalFlag(DEMO_SEEN_KEY);
  const [step, setStep] = useState(0);
  const [completed, setCompleted] = useState<boolean[]>(() => STEPS.map(() => false));
  const [phase, setPhase] = useState<UploadPhase>("idle");
  const [docTurns, setDocTurns] = useState<DemoTurn[]>([]);
  const [wsTurns, setWsTurns] = useState<DemoTurn[]>([]);
  const [finished, setFinished] = useState<number[]>([]);
  const [activePassage, setActivePassage] = useState<string | null>(null);
  const idRef = useRef(0);
  const done = step >= STEPS.length;

  useEffect(() => {
    setDemoSeen(true);
    // Mark once on first visit only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const complete = useCallback((i: number) => {
    setCompleted((c) => (c[i] ? c : c.map((v, j) => (j === i ? true : v))));
  }, []);

  const startUpload = () => {
    if (phase !== "idle") return;
    setPhase("uploading");
    setTimeout(() => setPhase("indexing"), 900);
    setTimeout(() => {
      setPhase("ready");
      complete(0);
    }, 3200);
  };

  const askDoc = (a: DemoAnswer) => {
    idRef.current += 1;
    setDocTurns((t) => [...t, { id: idRef.current, answer: a }]);
  };
  const askWs = (a: DemoAnswer) => {
    idRef.current += 1;
    setWsTurns((t) => [...t, { id: idRef.current, answer: a }]);
  };

  const onDocAnswerDone = (id: number) => {
    setFinished((f) => (f.includes(id) ? f : [...f, id]));
    complete(1);
    const turn = docTurns.find((t) => t.id === id);
    if (turn?.answer === FOLLOW_UP) complete(3);
  };

  const onCitation = (c: DemoCitation) => {
    setActivePassage(null);
    requestAnimationFrame(() => setActivePassage(c.passageId));
    complete(2);
  };

  const askedLeave = docTurns.some((t) => t.answer === DOC_QUESTIONS[0]);
  const askedFollowUp = docTurns.some((t) => t.answer === FOLLOW_UP);
  const docSuggestions =
    step === 3
      ? askedFollowUp
        ? []
        : askedLeave
          ? [FOLLOW_UP]
          : [DOC_QUESTIONS[0]!]
      : DOC_QUESTIONS.filter((q) => !docTurns.some((t) => t.answer === q));

  const go = (n: number) => {
    setStep(n);
    setActivePassage(null);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      {/* Top bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line-soft px-4 md:px-6">
        <div className="flex items-center gap-4">
          <Link href="/" className="text-[14px]">
            <Logo />
          </Link>
          <span className="hidden h-4 w-px bg-line md:block" />
          <span className="hidden text-[13px] text-fg-2 md:block">Interactive demo · no sign-up, nothing is uploaded</span>
        </div>
        <div className="flex items-center gap-2">
          <Show when="signed-in">
            <Link href="/dashboard" className={buttonClass("primary")}>
              Open DocuMind
            </Link>
          </Show>
          <Show when="signed-out">
            <Link href="/" className={buttonClass("ghost", "md", "hidden sm:inline-flex")}>
              Back to site
            </Link>
            <SignUpButton mode="modal" fallbackRedirectUrl="/dashboard">
              <button type="button" className={buttonClass("primary")}>
                Start free
              </button>
            </SignUpButton>
          </Show>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[340px_minmax(0,1fr)]">
        {/* Steps */}
        <aside className="border-b border-line-soft bg-bg-sunken p-4 lg:border-b-0 lg:border-r lg:p-6">
          <p className="text-[12px] font-medium text-fg-3">
            {done ? "Tour complete" : `Step ${step + 1} of ${STEPS.length}`}
          </p>
          <ol className="mt-4 space-y-1">
            {STEPS.map((s, i) => {
              const current = i === step;
              return (
                <li key={s.title}>
                  <button
                    type="button"
                    onClick={() => go(i)}
                    aria-current={current ? "step" : undefined}
                    className={`flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-left text-[13.5px] transition-colors ${
                      current ? "bg-surface-2 text-fg" : "text-fg-2 hover:bg-surface"
                    }`}
                  >
                    <span
                      className={`grid size-5 shrink-0 place-items-center rounded-full border text-[11px] tabular-nums transition-colors ${
                        completed[i] ? "border-fg bg-fg text-bg" : current ? "border-fg-2 text-fg" : "border-line text-fg-3"
                      }`}
                    >
                      {completed[i] ? <CheckIcon size={11} strokeWidth={2.4} /> : i + 1}
                    </span>
                    {s.title}
                  </button>
                  {current && (
                    <div className="animate-enter pb-3 pl-[42px] pr-2 pt-1">
                      <p className="text-[13.5px] leading-relaxed text-fg">{s.todo}</p>
                      <details className="group mt-3">
                        <summary className="cursor-pointer list-none text-[12.5px] text-fg-3 transition-colors hover:text-fg-2 [&::-webkit-details-marker]:hidden">
                          <span className="group-open:hidden">Show what happens behind the scenes</span>
                          <span className="hidden group-open:inline">Hide details</span>
                        </summary>
                        <p className="mt-2 text-[12.5px] leading-relaxed text-fg-3">{s.behind}</p>
                      </details>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="mt-6 flex items-center gap-2 lg:mt-8">
            <button type="button" onClick={() => go(Math.max(0, step - 1))} disabled={step === 0} className={buttonClass("ghost")}>
              Back
            </button>
            <button type="button" onClick={() => go(Math.min(STEPS.length, step + 1))} disabled={done} className={buttonClass("secondary")}>
              {step === STEPS.length - 1 ? "Finish" : "Next step"} <ArrowRightIcon size={14} />
            </button>
          </div>
        </aside>

        {/* Simulated app */}
        <main className="min-h-0 p-3 md:p-6">
          <div className="flex h-full min-h-[560px] flex-col overflow-hidden rounded-xl border border-line bg-bg shadow-[0_30px_80px_rgba(0,0,0,0.45)] lg:h-[calc(100dvh-56px-48px)]">
            {done ? (
              <Finished onRestart={() => go(0)} />
            ) : step === 0 ? (
              <UploadView phase={phase} onUpload={startUpload} />
            ) : step <= 3 ? (
              <ReaderView
                doc={HANDBOOK}
                activePassage={activePassage}
                chat={
                  <DemoChat
                    turns={docTurns}
                    finished={finished}
                    suggestions={docSuggestions}
                    onAsk={askDoc}
                    onCitation={onCitation}
                    onAnswerDone={onDocAnswerDone}
                    placeholder="Ask about northwind-handbook…"
                    emptyTitle="Ask northwind-handbook"
                  />
                }
              />
            ) : (
              <WorkspaceChatView
                chat={
                  <DemoChat
                    turns={wsTurns}
                    finished={finished}
                    multi
                    suggestions={wsTurns.length ? [] : [WORKSPACE_QUESTION]}
                    onAsk={askWs}
                    onCitation={() => complete(4)}
                    onAnswerDone={(id) => {
                      setFinished((f) => [...f, id]);
                      complete(4);
                    }}
                    placeholder="Ask across Onboarding…"
                    emptyTitle="Ask Onboarding"
                  />
                }
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

function FrameBar({ crumbs }: { crumbs: string[] }) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-1.5 border-b border-line-soft px-4 text-[13px]">
      {crumbs.map((c, i) => (
        <span key={c} className={i === crumbs.length - 1 ? "font-medium text-fg" : "text-fg-3"}>
          {i > 0 && <span className="mr-1.5 text-fg-3">/</span>}
          {c}
        </span>
      ))}
    </div>
  );
}

function UploadView({ phase, onUpload }: { phase: UploadPhase; onUpload: () => void }) {
  const docs = [HANDBOOK, CHECKLIST];
  const status = phase === "uploading" ? "queued" : phase === "indexing" ? "processing" : "ready";
  return (
    <div className="flex h-full flex-col">
      <FrameBar crumbs={["Workspaces", "Onboarding"]} />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-8 md:px-10">
        <h2 className="flex items-center gap-2.5 text-[22px] font-semibold tracking-[-0.02em]">
          <WorkspaceDot color="violet" className="size-2.5" /> Onboarding
        </h2>
        <p className="mt-1 text-[14px] text-fg-2">
          {phase === "idle" ? "Empty workspace." : `2 documents${phase === "ready" ? " · ready for questions" : ""}`}
        </p>

        <button
          type="button"
          onClick={onUpload}
          disabled={phase !== "idle"}
          className={`mt-6 w-full rounded-xl border border-dashed px-6 py-8 text-center transition-colors ${
            phase === "idle"
              ? "cursor-pointer border-fg-3 bg-surface/50 hover:border-fg-2 hover:bg-surface"
              : "border-line bg-surface/30"
          }`}
        >
          <span className="mx-auto mb-3 grid size-10 place-items-center rounded-lg border border-line bg-surface-2 text-fg-2">
            <UploadIcon size={18} />
          </span>
          <span className="block text-[14px] text-fg">
            {phase === "idle" ? (
              <>
                <span className="font-medium">Click to upload the sample files</span>
              </>
            ) : (
              "Sample files added"
            )}
          </span>
          <span className="mt-0.5 block text-[12px] text-fg-3">northwind-handbook.pdf · it-onboarding-checklist.docx</span>
        </button>

        {phase !== "idle" && (
          <div className="mt-5 overflow-hidden rounded-xl border border-line-soft">
            {docs.map((d, i) => (
              <div
                key={d.id}
                className="grid animate-enter grid-cols-[minmax(0,1fr)_110px] items-center gap-4 border-b border-line-soft px-4 py-3 last:border-b-0"
                style={{ animationDelay: `${i * 80}ms` }}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 grid h-[22px] w-9 shrink-0 place-items-center rounded border border-line font-mono text-[9.5px] text-fg-2">
                    {d.filename.split(".").pop()!.toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] text-fg">{d.filename}</span>
                    <span className="block text-[12.5px] text-fg-3">
                      {phase === "ready" ? (
                        <span className="animate-fade">{d.summary}</span>
                      ) : (
                        "Reading and indexing…"
                      )}
                    </span>
                  </span>
                </div>
                <StatusBadge status={status} />
              </div>
            ))}
          </div>
        )}
        {phase === "ready" && (
          <p className="mt-4 animate-fade text-[13px] text-fg-2">Both files are indexed. Continue to the next step to ask a question.</p>
        )}
      </div>
    </div>
  );
}

function ReaderView({ doc, activePassage, chat }: { doc: DemoDoc; activePassage: string | null; chat: React.ReactNode }) {
  const textRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!activePassage) return;
    textRef.current
      ?.querySelector<HTMLElement>(`[data-passage="${activePassage}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [activePassage]);

  return (
    <div className="flex h-full flex-col">
      <FrameBar crumbs={["Onboarding", doc.filename]} />
      <div className="flex min-h-0 flex-1">
        <section aria-label="Document text" className="hidden w-[46%] flex-col border-r border-line-soft bg-bg-sunken md:flex">
          <div className="flex h-10 shrink-0 items-center border-b border-line-soft px-4 text-[12.5px] text-fg-3">
            {doc.filename.replace(/\.[^.]+$/, "")} · {doc.pages} pages
          </div>
          <div ref={textRef} className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            <article className="text-[13.5px] leading-[1.75] text-fg-2">
              {doc.blocks.map((b) => (
                <div key={b.label} className="mb-6">
                  <p className="mb-1.5 text-[11.5px] font-medium text-fg-3">{b.label}</p>
                  {b.passages.map((p) => (
                    <p
                      key={p.id}
                      data-passage={p.id}
                      className={`mb-3 rounded-sm px-1 -mx-1 transition-colors duration-300 ${activePassage === p.id ? "passage-active text-fg" : ""}`}
                    >
                      {p.text}
                    </p>
                  ))}
                </div>
              ))}
            </article>
          </div>
        </section>
        <section aria-label="Chat" className="min-h-0 min-w-0 flex-1">
          {chat}
        </section>
      </div>
    </div>
  );
}

function WorkspaceChatView({ chat }: { chat: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-line-soft px-4 text-[13px]">
        <span>
          <span className="text-fg-3">Onboarding / </span>
          <span className="font-medium text-fg">Ask</span>
        </span>
        <span className="text-[12.5px] text-fg-3">2 ready documents</span>
      </div>
      <div className="min-h-0 flex-1">{chat}</div>
    </div>
  );
}

function Finished({ onRestart }: { onRestart: () => void }) {
  return (
    <div className="grid h-full animate-enter place-items-center px-6 py-16 text-center">
      <div className="max-w-md">
        <span className="mx-auto grid size-11 place-items-center rounded-full border border-line bg-surface text-fg">
          <CheckIcon size={18} />
        </span>
        <h2 className="mt-5 text-[22px] font-semibold tracking-[-0.02em]">That’s the whole flow</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-fg-2">
          Upload, ask, check the source, follow up, and ask across a workspace. Try it with your own documents next.
        </p>
        <div className="mt-7 flex justify-center gap-2">
          <Show when="signed-in">
            <Link href="/dashboard" className={buttonClass("primary", "lg")}>
              Open DocuMind
            </Link>
          </Show>
          <Show when="signed-out">
            <SignUpButton mode="modal" fallbackRedirectUrl="/dashboard">
              <button type="button" className={buttonClass("primary", "lg")}>
                Start free
              </button>
            </SignUpButton>
          </Show>
          <button type="button" onClick={onRestart} className={buttonClass("ghost", "lg")}>
            Replay the tour
          </button>
        </div>
      </div>
    </div>
  );
}
