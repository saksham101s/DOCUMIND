"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { parseSseEvents } from "@/lib/sse";
import CitationTag from "./CitationTag";

export type Citation = {
  ref?: number;
  chunk_id: string;
  page_number: number | null;
  section?: string | null;
  document_id?: string;
  filename?: string;
  excerpt: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[] | null;
};

type ChatSummary = { id: string; title: string | null; created_at: string };

type ChatPanelProps = {
  /** null = library chat across all of the user's ready documents. */
  documentId: string | null;
  documentName: string;
  summary?: string | null;
  suggestedQuestions?: string[] | null;
};

const LIBRARY_PROMPTS = [
  "What topics do my documents cover?",
  "Compare what my documents say about the same subject.",
  "Which document mentions deadlines or dates?",
  "Summarize the most important facts across my documents.",
];

const STARTER_PROMPTS = [
  "Summarize the main points of this document.",
  "What are the key takeaways and conclusions?",
  "List the core requirements or facts mentioned.",
  "Explain any key terms defined in the text.",
];

export default function ChatPanel({ documentId, documentName, summary, suggestedQuestions }: ChatPanelProps) {
  const isLibrary = documentId === null;
  const starters = suggestedQuestions?.length
    ? suggestedQuestions
    : isLibrary
      ? LIBRARY_PROMPTS
      : STARTER_PROMPTS;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatId, setChatId] = useState<string | null>(null);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const tempIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const refreshChats = useCallback(async () => {
    try {
      const res = await fetch(documentId ? `/api/chats?documentId=${documentId}` : "/api/chats");
      if (res.ok) setChats((await res.json()).chats ?? []);
    } catch {
      // non-critical
    }
  }, [documentId]);

  const loadChat = useCallback(
    async (targetChatId: string | null, signal?: { cancelled: boolean }) => {
      setLoadingHistory(true);
      setError(null);
      try {
        const qs = new URLSearchParams(documentId ? { documentId } : {});
        if (targetChatId) qs.set("chatId", targetChatId);
        const res = await fetch(`/api/chat?${qs}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        if (signal?.cancelled) return;
        setChatId(data.chatId);
        setMessages(data.messages ?? []);
      } catch {
        if (!signal?.cancelled) setError("Could not load chat history. Refresh the page.");
      } finally {
        if (!signal?.cancelled) setLoadingHistory(false);
      }
    },
    [documentId],
  );

  useEffect(() => {
    const signal = { cancelled: false };
    queueMicrotask(() => {
      loadChat(null, signal);
      refreshChats();
    });
    return () => {
      signal.cancelled = true;
      abortRef.current?.abort();
    };
  }, [loadChat, refreshChats]);

  const startNewChat = () => {
    if (streaming) return;
    setChatId(null);
    setMessages([]);
    setError(null);
  };

  const stopGenerating = () => abortRef.current?.abort();

  const sendMessage = async (textToSend?: string) => {
    const text = (textToSend ?? input).trim();
    if (!text || streaming) return;

    setError(null);
    setInput("");
    setStreaming(true);

    tempIdRef.current += 1;
    const assistantId = `temp-assistant-${tempIdRef.current}`;
    setMessages((prev) => [
      ...prev,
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
        body: JSON.stringify({ documentId, message: text, chatId }),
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
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + chunk } : m)),
            );
          } else if (event === "done") {
            citations = payload.citations ?? [];
            if (payload.chatId && payload.chatId !== chatId) {
              setChatId(payload.chatId);
              refreshChats();
            }
          } else if (event === "error") {
            throw new Error(payload.message ?? "Answer generation failed.");
          }
        }
      }

      setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, citations } : m)));
    } catch (err) {
      if (controller.signal.aborted) {
        // Stopped by the user: keep what was received (the server saves it too).
        setMessages((prev) =>
          received
            ? prev.map((m) => (m.id === assistantId ? { ...m, content: `${received}\n\n_(stopped)_` } : m))
            : prev.filter((m) => m.id !== assistantId),
        );
        // A brand-new chat is created server-side on save; switch to it.
        if (!chatId && received) {
          setTimeout(() => {
            loadChat(null);
            refreshChats();
          }, 800);
        }
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        setInput(text);
        setError(err instanceof Error ? err.message : "Could not get an answer. Try again.");
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  };

  const copyToClipboard = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const exportChat = () => {
    if (messages.length === 0) return;
    const markdown = messages
      .map((m) => {
        const cites = (m.citations ?? [])
          .map((c) => {
            const where = [c.filename, c.page_number != null ? `page ${c.page_number}` : null, c.section]
              .filter(Boolean)
              .join(", ");
            return `- [${c.ref ?? "?"}] ${where || "source"}: ${c.excerpt}`;
          })
          .join("\n");
        return `### ${m.role === "user" ? "Question" : "DocuMind answer"}\n\n${m.content}\n${cites ? `\n**Sources**\n${cites}\n` : ""}`;
      })
      .join("\n---\n\n");

    const blob = new Blob([markdown], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${documentName}-chat-transcript.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-ink">
      {/* Sub-header controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-2.5 bg-ink-soft/40">
        <div className="flex items-center gap-3">
          <select
            aria-label="Conversation"
            value={chatId ?? ""}
            disabled={streaming}
            onChange={(e) => (e.target.value ? loadChat(e.target.value) : startNewChat())}
            className="max-w-[220px] truncate rounded-lg border border-white/10 bg-ink-soft px-2 py-1 font-mono-label text-[11px] text-paper focus:border-marker/50 focus:outline-none"
          >
            <option value="">{chatId ? "＋ New conversation" : "New conversation"}</option>
            {chats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title || "Untitled"}
              </option>
            ))}
          </select>
          {chatId && (
            <button
              type="button"
              onClick={startNewChat}
              disabled={streaming}
              className="font-mono-label text-[10px] uppercase text-marker hover:underline disabled:opacity-40 cursor-pointer"
            >
              ＋ New chat
            </button>
          )}
        </div>
        <div className="flex items-center gap-4">
          {documentId && (
            <a
              href={`/api/documents/${documentId}/file`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono-label text-[10px] uppercase text-muted hover:text-white"
            >
              View original ↗
            </a>
          )}
          {messages.length > 0 && (
            <button
              onClick={exportChat}
              className="font-mono-label text-[10px] uppercase text-muted hover:text-white transition-colors cursor-pointer"
              title="Export conversation as Markdown"
            >
              Export chat
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-6 overflow-y-auto px-4 py-6 md:px-8 max-w-4xl mx-auto w-full">
        {loadingHistory ? (
          <div className="flex items-center justify-center gap-3 py-16 text-muted">
            <div className="h-4 w-4 rounded-full border-2 border-marker border-t-transparent animate-spin"></div>
            <span className="font-mono-label text-xs uppercase">Loading conversation…</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="mx-auto max-w-xl text-center py-10">
            <h2 className="font-display text-2xl text-white">
              Ask anything about <span className="highlight-mark">{documentName}</span>
            </h2>
            {summary ? (
              <p className="mt-4 rounded-xl border border-white/10 bg-ink-soft/40 p-4 text-left text-sm text-paper/90 leading-relaxed">
                <span className="mb-1 block font-mono-label text-[10px] uppercase text-marker">Overview</span>
                {summary}
              </p>
            ) : null}
            <p className="mt-3 text-sm text-muted leading-relaxed">
              {isLibrary
                ? "Answers draw on all of your ready documents and name the document each fact comes from."
                : "Answers come only from this document, with citations you can check."}{" "}
              Follow-up questions remember the conversation.
            </p>
            <div className="mt-8">
              <p className="font-mono-label text-[10px] uppercase text-muted tracking-wider mb-3">Suggested questions</p>
              <div className="grid gap-2 sm:grid-cols-2 text-left">
                {starters.map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => sendMessage(prompt)}
                    className="rounded-xl border border-white/10 bg-ink-soft/60 p-3 text-xs text-paper/90 hover:border-marker/50 hover:bg-ink-soft hover:text-white transition-all text-left group cursor-pointer"
                  >
                    <span className="text-marker font-mono-label text-[10px] mr-1.5">→</span>
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`group relative max-w-[90%] sm:max-w-[85%] rounded-2xl p-5 shadow-lg ${
                  msg.role === "user"
                    ? "rounded-tr-xs bg-rule/20 border border-rule/30 text-white"
                    : "rounded-tl-xs bg-ink-soft/90 border border-white/10 text-white/95"
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono-label text-[10px] uppercase font-semibold tracking-wider text-muted">
                    {msg.role === "user" ? "You" : "DocuMind"}
                  </span>
                  {msg.role === "assistant" && msg.content && (
                    <button
                      onClick={() => copyToClipboard(msg.id, msg.content)}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity font-mono-label text-[10px] uppercase text-muted hover:text-white cursor-pointer"
                    >
                      {copiedId === msg.id ? <span className="text-marker font-bold">✓ Copied</span> : "Copy"}
                    </button>
                  )}
                </div>

                <div className="text-sm leading-relaxed text-paper/95">
                  {msg.role === "assistant" && streaming && msg.content === "" ? (
                    <div className="flex items-center gap-2 text-muted py-1 font-mono-label text-xs">
                      <span className="h-2 w-2 rounded-full bg-marker animate-ping"></span>
                      <span>Searching the document &amp; writing an answer…</span>
                    </div>
                  ) : msg.role === "assistant" ? (
                    <div className="markdown-body">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  )}
                </div>

                {msg.role === "assistant" && msg.citations && msg.citations.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center gap-2">
                    <span className="font-mono-label text-[10px] uppercase text-muted mr-1">Sources:</span>
                    {msg.citations.map((c) => (
                      <CitationTag
                        key={c.chunk_id}
                        index={c.ref}
                        pageNumber={c.page_number}
                        section={c.section}
                        filename={isLibrary ? c.filename : undefined}
                        excerpt={c.excerpt}
                        chunkId={c.chunk_id}
                        documentId={c.document_id ?? documentId ?? undefined}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="max-w-3xl mx-auto w-full px-6 py-2">
          <p className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-400" role="alert">
            {error}
          </p>
        </div>
      )}

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="border-t border-white/10 p-4 md:p-6 bg-ink-soft/40 backdrop-blur-md"
      >
        <div className="mx-auto flex max-w-3xl items-end gap-3">
          <textarea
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
            placeholder={`Ask a question about ${documentName}… (Shift+Enter for a new line)`}
            disabled={streaming || loadingHistory}
            className="flex-1 resize-none max-h-40 rounded-2xl border border-white/15 bg-ink-soft px-5 py-3 text-sm text-white placeholder:text-muted focus:border-marker/60 focus:outline-none disabled:opacity-50 font-sans shadow-inner field-sizing-content"
          />
          {streaming ? (
            <button
              type="button"
              onClick={stopGenerating}
              className="rounded-full border border-white/20 px-6 py-3 font-mono-label text-xs uppercase font-bold text-white transition-all hover:bg-white/10 cursor-pointer shrink-0"
            >
              ■ Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim() || loadingHistory}
              className="rounded-full bg-marker px-6 py-3 font-mono-label text-xs uppercase font-bold text-ink-on-paper transition-all hover:scale-[1.03] active:scale-95 disabled:opacity-40 shadow-md cursor-pointer shrink-0"
            >
              Send
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
