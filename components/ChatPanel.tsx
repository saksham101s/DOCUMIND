"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { parseSseEvents } from "@/lib/sse";
import { LogoMark } from "@/components/ui/Logo";
import { buttonClass } from "@/components/ui/button";
import {
  ArrowUpIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  ExternalIcon,
  PlusIcon,
  StopIcon,
} from "@/components/ui/icons";

export type Citation = {
  ref?: number;
  chunk_id: string;
  page_number: number | null;
  section?: string | null;
  document_id?: string;
  filename?: string;
  excerpt: string;
  inferred?: boolean;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[] | null;
};

export type ChatScopeProp =
  | { kind: "document"; documentId: string; name: string }
  | { kind: "workspace"; workspaceId: string; name: string }
  | { kind: "library" };

type ChatSummary = { id: string; title: string | null; created_at: string };

type ChatPanelProps = {
  scope: ChatScopeProp;
  summary?: string | null;
  suggestedQuestions?: string[] | null;
  /** Sent automatically once (e.g. from an "Ask" box elsewhere). */
  initialQuestion?: string | null;
  /** Open this conversation instead of the most recent one. */
  initialChatId?: string | null;
  /** When set (document reader), citation clicks are handed to the parent instead of expanding inline. */
  onCitationSelect?: (citation: Citation) => void;
  /** Extra controls for the right end of the conversation bar. */
  toolbarExtra?: React.ReactNode;
};

const PROMPTS: Record<ChatScopeProp["kind"], string[]> = {
  document: [
    "Summarize the main points of this document.",
    "What are the key dates, numbers or deadlines?",
    "List the requirements or rules it sets out.",
    "Explain the key terms it defines.",
  ],
  workspace: [
    "What do the documents in this workspace cover?",
    "Where do these documents agree or disagree?",
    "Which document mentions deadlines or dates?",
    "Summarize the most important facts across them.",
  ],
  library: [
    "What topics do my documents cover?",
    "Compare what my documents say about the same subject.",
    "Which document mentions deadlines or dates?",
    "Summarize the most important facts across my documents.",
  ],
};

function scopeQuery(scope: ChatScopeProp): Record<string, string> {
  if (scope.kind === "document") return { documentId: scope.documentId };
  if (scope.kind === "workspace") return { workspaceId: scope.workspaceId };
  return {};
}

function scopeTitle(scope: ChatScopeProp): string {
  if (scope.kind === "library") return "all your documents";
  return scope.name;
}

/** "[2]" in answers becomes a link the Markdown renderer turns into a citation chip. */
export function linkCitationMarkers(content: string): string {
  return content.replace(/\[(\d{1,2})\](?![(:])/g, "[$1](#cite-$1)");
}

export function citationLocator(c: Citation, withFile: boolean): string {
  const where = c.page_number != null ? `p. ${c.page_number}` : c.section ? c.section : "source";
  const file = withFile && c.filename ? c.filename.replace(/\.[^.]+$/, "") : null;
  return file ? `${file} · ${where}` : where;
}

export default function ChatPanel({
  scope,
  summary,
  suggestedQuestions,
  initialQuestion,
  initialChatId,
  onCitationSelect,
  toolbarExtra,
}: ChatPanelProps) {
  const router = useRouter();
  const pathname = usePathname();
  const multi = scope.kind !== "document";
  const starters = suggestedQuestions?.length ? suggestedQuestions : PROMPTS[scope.kind];
  const queryKey = JSON.stringify(scopeQuery(scope));

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatId, setChatId] = useState<string | null>(null);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openSource, setOpenSource] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const tempIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const autoSentRef = useRef(false);
  const stickToBottom = useRef(true);

  // Keep the newest text in view while streaming, unless the reader scrolled up.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const refreshChats = useCallback(async () => {
    try {
      const res = await fetch(`/api/chats?${new URLSearchParams(JSON.parse(queryKey))}`);
      if (res.ok) setChats((await res.json()).chats ?? []);
    } catch {
      // non-critical
    }
  }, [queryKey]);

  const loadChat = useCallback(
    async (targetChatId: string | null, signal?: { cancelled: boolean }) => {
      setLoadingHistory(true);
      setError(null);
      setOpenSource(null);
      try {
        const qs = new URLSearchParams(JSON.parse(queryKey));
        if (targetChatId) qs.set("chatId", targetChatId);
        const res = await fetch(`/api/chat?${qs}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        if (signal?.cancelled) return;
        setChatId(data.chatId);
        setMessages(data.messages ?? []);
        stickToBottom.current = true;
      } catch (err) {
        if (!signal?.cancelled) setError(err instanceof Error && err.message ? err.message : "Could not load this conversation.");
      } finally {
        if (!signal?.cancelled) setLoadingHistory(false);
      }
    },
    [queryKey],
  );

  const sendMessage = useCallback(
    async (textToSend?: string, opts?: { fresh?: boolean }) => {
      const text = (textToSend ?? input).trim();
      if (!text || streaming) return;
      const activeChat = opts?.fresh ? null : chatId;

      setError(null);
      setInput("");
      setStreaming(true);
      stickToBottom.current = true;

      tempIdRef.current += 1;
      const assistantId = `temp-assistant-${tempIdRef.current}`;
      setMessages((prev) => [
        ...(opts?.fresh ? [] : prev),
        { id: `temp-user-${tempIdRef.current}`, role: "user", content: text },
        { id: assistantId, role: "assistant", content: "", citations: [] },
      ]);

      const controller = new AbortController();
      abortRef.current = controller;
      let received = "";

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...JSON.parse(queryKey), message: text, chatId: activeChat }),
          signal: controller.signal,
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error ?? "Request failed.");
        }
        const reader = res.body?.getReader();
        if (!reader) throw new Error("No response stream.");

        const decoder = new TextDecoder();
        let buffer = "";
        let citations: Citation[] = [];
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parsed = parseSseEvents(buffer);
          buffer = parsed.rest;
          for (const { event, data } of parsed.events) {
            const payload = data as { text?: string; chatId?: string; citations?: Citation[]; message?: string };
            if (event === "token" && payload.text) {
              received += payload.text;
              const chunk = payload.text;
              setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + chunk } : m)));
            } else if (event === "done") {
              citations = payload.citations ?? [];
              if (payload.chatId && payload.chatId !== activeChat) {
                setChatId(payload.chatId);
                refreshChats();
                router.refresh();
              }
            } else if (event === "error") {
              throw new Error(payload.message ?? "Answer generation failed.");
            }
          }
        }
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, citations } : m)));
      } catch (err) {
        if (controller.signal.aborted) {
          setMessages((prev) =>
            received
              ? prev.map((m) => (m.id === assistantId ? { ...m, content: `${received}\n\n_(stopped)_` } : m))
              : prev.filter((m) => m.id !== assistantId),
          );
          if (!activeChat && received) {
            setTimeout(() => {
              loadChat(null);
              refreshChats();
            }, 800);
          }
        } else {
          setMessages((prev) => prev.filter((m) => m.id !== assistantId && !(m.role === "user" && m.content === text && m.id.startsWith("temp-"))));
          setInput(text);
          setError(err instanceof Error ? err.message : "Could not get an answer. Try again.");
        }
      } finally {
        abortRef.current = null;
        setStreaming(false);
        queueMicrotask(() => inputRef.current?.focus());
      }
    },
    [input, streaming, chatId, queryKey, refreshChats, loadChat, router],
  );

  useEffect(() => {
    const signal = { cancelled: false };
    queueMicrotask(async () => {
      refreshChats();
      if (initialQuestion && !autoSentRef.current) {
        autoSentRef.current = true;
        setLoadingHistory(false);
        // Drop ?q= so a refresh doesn't ask again.
        router.replace(pathname, { scroll: false });
        sendMessage(initialQuestion, { fresh: true });
        return;
      }
      await loadChat(initialChatId ?? null, signal);
    });
    return () => {
      signal.cancelled = true;
      abortRef.current?.abort();
    };
    // Load once per scope; initial values are read on mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey]);

  const startNewChat = () => {
    if (streaming) return;
    setChatId(null);
    setMessages([]);
    setError(null);
    setHistoryOpen(false);
    inputRef.current?.focus();
  };

  const copy = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const exportChat = () => {
    if (messages.length === 0) return;
    const markdown = messages
      .map((m) => {
        const cites = (m.citations ?? [])
          .map((c) => `- [${c.ref ?? "?"}] ${citationLocator(c, true)}: ${c.excerpt}`)
          .join("\n");
        return `### ${m.role === "user" ? "Question" : "Answer"}\n\n${m.content}\n${cites ? `\n**Sources**\n${cites}\n` : ""}`;
      })
      .join("\n---\n\n");
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${scopeTitle(scope).replace(/[^\w-]+/g, "-")}-chat.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectCitation = (messageId: string, c: Citation) => {
    if (onCitationSelect) onCitationSelect(c);
    const key = `${messageId}:${c.chunk_id}`;
    setOpenSource((cur) => (cur === key && !onCitationSelect ? null : key));
  };

  const currentTitle = chats.find((c) => c.id === chatId)?.title ?? (chatId ? "Conversation" : "New conversation");

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Conversation bar */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line-soft px-3">
        <div className="relative min-w-0">
          <button
            type="button"
            onClick={() => setHistoryOpen((o) => !o)}
            disabled={streaming}
            aria-expanded={historyOpen}
            className="flex h-7 max-w-[280px] cursor-pointer items-center gap-1.5 rounded-md px-2 text-[13px] text-fg-2 transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-50"
          >
            <span className="truncate">{currentTitle}</span>
            <ChevronDownIcon size={13} className="shrink-0 text-fg-3" />
          </button>
          {historyOpen && (
            <ConversationList
              chats={chats}
              activeId={chatId}
              onPick={(id) => {
                setHistoryOpen(false);
                loadChat(id);
              }}
              onNew={startNewChat}
              onClose={() => setHistoryOpen(false)}
            />
          )}
        </div>
        <div className="flex items-center gap-0.5">
          <button type="button" onClick={startNewChat} disabled={streaming} className={buttonClass("ghost", "sm")}>
            <PlusIcon size={14} /> New chat
          </button>
          {messages.length > 0 && (
            <button type="button" onClick={exportChat} title="Export as Markdown" className={buttonClass("ghost", "sm")}>
              <DownloadIcon size={14} />
              <span className="hidden sm:inline">Export</span>
            </button>
          )}
          {toolbarExtra}
        </div>
      </div>

      {/* Messages */}
      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <div className="mx-auto w-full max-w-[720px] px-5 py-8">
          {loadingHistory ? (
            <div className="space-y-6" aria-label="Loading conversation">
              <div className="ml-auto h-9 w-2/5 skeleton" />
              <div className="space-y-2">
                <div className="h-3.5 w-11/12 skeleton" />
                <div className="h-3.5 w-4/5 skeleton" />
                <div className="h-3.5 w-3/5 skeleton" />
              </div>
            </div>
          ) : messages.length === 0 ? (
            <EmptyState scope={scope} summary={summary} starters={starters} onPick={(q) => sendMessage(q)} />
          ) : (
            <div className="space-y-8">
              {messages.map((msg, idx) =>
                msg.role === "user" ? (
                  <div key={msg.id} className="flex animate-enter justify-end">
                    <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md border border-line bg-surface-2 px-4 py-2.5 text-[14px] leading-relaxed text-fg">
                      {msg.content}
                    </p>
                  </div>
                ) : (
                  <div key={msg.id} className="group animate-enter">
                    <div className="mb-2 flex items-center gap-2 text-[12px] text-fg-3">
                      <span className="grid size-5 place-items-center rounded-md border border-line bg-surface text-fg-2">
                        <LogoMark size={12} />
                      </span>
                      DocuMind
                    </div>
                    {streaming && idx === messages.length - 1 && msg.content === "" ? (
                      <p className="flex items-center gap-2 text-[14px] text-fg-3">
                        <span className="size-1.5 animate-pulse-soft rounded-full bg-fg-2" />
                        {multi ? "Searching your documents…" : "Reading the document…"}
                      </p>
                    ) : (
                      <div className="markdown-body text-[14.5px] text-fg/90">
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm]}
                          components={{
                            a: ({ href, children }) => {
                              const ref = href?.startsWith("#cite-") ? Number(href.slice(6)) : null;
                              const c = ref != null ? msg.citations?.find((x) => x.ref === ref) : undefined;
                              if (ref == null) {
                                return (
                                  <a href={href} target="_blank" rel="noopener noreferrer">
                                    {children}
                                  </a>
                                );
                              }
                              return (
                                <button
                                  type="button"
                                  disabled={!c}
                                  onClick={() => c && selectCitation(msg.id, c)}
                                  aria-label={c ? `Source ${ref}: ${citationLocator(c, multi)}` : `Source ${ref}`}
                                  className="mx-0.5 inline-flex h-[18px] min-w-[18px] -translate-y-px cursor-pointer items-center justify-center rounded border border-line bg-surface-2 px-1 align-middle font-mono text-[10.5px] text-fg-2 no-underline transition-colors hover:border-fg-3 hover:text-fg disabled:cursor-default"
                                >
                                  {ref}
                                </button>
                              );
                            },
                          }}
                        >
                          {linkCitationMarkers(msg.content)}
                        </ReactMarkdown>
                        {streaming && idx === messages.length - 1 && (
                          <span aria-hidden="true" className="ml-0.5 inline-block h-4 w-[2px] translate-y-[3px] animate-caret bg-fg-2" />
                        )}
                      </div>
                    )}

                    {msg.citations && msg.citations.length > 0 && (
                      <div className="mt-4">
                        <p className="mb-1.5 text-[12px] text-fg-3">
                          {msg.citations.every((c) => c.inferred) ? "Related passages" : "Sources"}
                        </p>
                        <ul className="overflow-hidden rounded-lg border border-line-soft">
                          {msg.citations.map((c) => {
                            const key = `${msg.id}:${c.chunk_id}`;
                            const open = openSource === key;
                            const docId = c.document_id ?? (scope.kind === "document" ? scope.documentId : undefined);
                            return (
                              <li key={c.chunk_id} className="border-b border-line-soft last:border-b-0">
                                <button
                                  type="button"
                                  onClick={() => selectCitation(msg.id, c)}
                                  aria-expanded={onCitationSelect ? undefined : open}
                                  aria-label={`View source ${c.ref ?? ""}: ${citationLocator(c, multi)}`}
                                  className={`flex w-full cursor-pointer items-start gap-3 px-3 py-2 text-left transition-colors hover:bg-surface ${open ? "bg-surface" : ""}`}
                                >
                                  <span className="mt-px font-mono text-[11px] text-fg-3">{c.ref ?? "•"}</span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block text-[13px] text-fg-2">{citationLocator(c, multi)}</span>
                                    <span className={`block text-[12.5px] leading-relaxed text-fg-3 ${open ? "" : "truncate"}`}>
                                      {c.excerpt}
                                    </span>
                                  </span>
                                </button>
                                {open && !onCitationSelect && docId && (
                                  <div className="flex animate-fade gap-4 px-3 pb-2.5 pl-9 text-[12px]">
                                    <Link href={`/documents/${docId}`} className="text-fg-2 underline-offset-2 hover:text-fg hover:underline">
                                      Open in reader
                                    </Link>
                                    <a
                                      href={`/api/documents/${docId}/file${c.page_number != null ? `?page=${c.page_number}` : ""}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-fg-2 underline-offset-2 hover:text-fg hover:underline"
                                    >
                                      Open original{c.page_number != null ? ` at page ${c.page_number}` : ""}
                                      <ExternalIcon size={12} />
                                    </a>
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}

                    {msg.content && !(streaming && idx === messages.length - 1) && (
                      <div className="mt-2 flex opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <button
                          type="button"
                          onClick={() => copy(msg.id, msg.content)}
                          className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-[12px] text-fg-3 transition-colors hover:bg-surface-2 hover:text-fg"
                        >
                          {copiedId === msg.id ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
                          {copiedId === msg.id ? "Copied" : "Copy"}
                        </button>
                      </div>
                    )}
                  </div>
                ),
              )}
            </div>
          )}
        </div>
      </div>

      {/* Composer */}
      <div className="shrink-0 px-4 pb-4">
        {error && (
          <p role="alert" className="mx-auto mb-2 max-w-[720px] animate-fade rounded-lg border border-bad/25 bg-bad/10 px-3 py-2 text-[13px] text-bad">
            {error}
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="mx-auto flex max-w-[720px] items-end gap-2 rounded-xl border border-line bg-surface p-2 transition-colors focus-within:border-fg-3"
        >
          <textarea
            ref={inputRef}
            value={input}
            rows={1}
            maxLength={4000}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                sendMessage();
              }
            }}
            placeholder={`Ask about ${scopeTitle(scope)}…`}
            aria-label="Your question"
            disabled={loadingHistory}
            className="field-sizing-content max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-[14px] text-fg outline-none placeholder:text-fg-3 disabled:opacity-50"
          />
          {streaming ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              aria-label="Stop generating"
              className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-line text-fg transition-colors hover:bg-surface-3"
            >
              <StopIcon size={14} />
            </button>
          ) : (
            <button
              type="submit"
              aria-label="Send"
              disabled={!input.trim() || loadingHistory}
              className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg bg-accent text-accent-fg transition-opacity hover:bg-white disabled:opacity-30"
            >
              <ArrowUpIcon size={16} />
            </button>
          )}
        </form>
        <p className="mx-auto mt-1.5 max-w-[720px] px-1 text-[11.5px] text-fg-3">
          Answers come only from {multi ? "your documents" : "this document"} and cite their sources. Shift+Enter for a new line.
        </p>
      </div>
    </div>
  );
}

function EmptyState({
  scope,
  summary,
  starters,
  onPick,
}: {
  scope: ChatScopeProp;
  summary?: string | null;
  starters: string[];
  onPick: (q: string) => void;
}) {
  return (
    <div className="animate-enter pt-6">
      <h2 className="text-[22px] font-semibold tracking-[-0.02em]">
        {scope.kind === "library" ? "Ask across all your documents" : `Ask ${scope.name}`}
      </h2>
      <p className="mt-1.5 text-[14px] text-fg-2">
        {scope.kind === "document"
          ? "Answers come from this document only, with the passage each fact came from."
          : "Answers draw on every ready document and say which one each fact came from."}
      </p>
      {summary && (
        <div className="mt-6 rounded-xl border border-line-soft bg-surface p-4">
          <p className="text-[12px] font-medium text-fg-3">Overview</p>
          <p className="mt-1.5 text-[14px] leading-relaxed text-fg-2">{summary}</p>
        </div>
      )}
      <p className="mt-8 text-[12px] font-medium text-fg-3">Try asking</p>
      <ul className="mt-2 divide-y divide-line-soft overflow-hidden rounded-xl border border-line-soft">
        {starters.map((q) => (
          <li key={q}>
            <button
              type="button"
              onClick={() => onPick(q)}
              className="group flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left text-[14px] text-fg-2 transition-colors hover:bg-surface hover:text-fg"
            >
              {q}
              <ArrowUpIcon size={14} className="shrink-0 rotate-45 text-fg-3 opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ConversationList({
  chats,
  activeId,
  onPick,
  onNew,
  onClose,
}: {
  chats: ChatSummary[];
  activeId: string | null;
  onPick: (id: string) => void;
  onNew: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="absolute left-0 top-full z-30 mt-1 w-[300px] animate-pop rounded-lg border border-line bg-surface-2 p-1 shadow-[0_12px_40px_rgba(0,0,0,0.5)]"
    >
      <button
        type="button"
        onClick={onNew}
        className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] text-fg-2 hover:bg-surface-3 hover:text-fg"
      >
        <PlusIcon size={14} /> New conversation
      </button>
      {chats.length > 0 && <div className="my-1 h-px bg-line-soft" />}
      <div className="max-h-72 overflow-y-auto">
        {chats.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onPick(c.id)}
            className={`flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 text-left text-[13px] hover:bg-surface-3 ${
              c.id === activeId ? "text-fg" : "text-fg-2"
            }`}
          >
            <span className="truncate">{c.title || "Untitled"}</span>
            <span className="shrink-0 text-[11px] text-fg-3">{shortDate(c.created_at)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function shortDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const days = (now.getTime() - d.getTime()) / 86_400_000;
  if (days < 6) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}
