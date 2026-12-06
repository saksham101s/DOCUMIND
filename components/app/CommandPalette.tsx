"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { WorkspaceDot } from "@/components/ui/WorkspaceDot";
import { Kbd } from "@/components/ui/Kbd";
import {
  AskIcon,
  ClockIcon,
  FileIcon,
  HelpIcon,
  HomeIcon,
  PlayIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
} from "@/components/ui/icons";
import type { ShellWorkspace } from "./AppShell";

type Item = { id: string; group: string; label: string; hint?: string; icon: React.ReactNode; run: () => void };

type Props = {
  open: boolean;
  onClose: () => void;
  workspaces: ShellWorkspace[];
  onCreateWorkspace: () => void;
};

type Doc = { id: string; filename: string; status: string; workspace_id: string | null };

export default function CommandPalette({ open, onClose, workspaces, onCreateWorkspace }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [docs, setDocs] = useState<Doc[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Reset and load documents each time the palette opens.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setQuery("");
      setActive(0);
    }
  }

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => inputRef.current?.focus());
    let cancelled = false;
    fetch("/api/documents")
      .then((r) => (r.ok ? r.json() : { documents: [] }))
      .then((d) => !cancelled && setDocs(d.documents ?? []))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const go = (href: string) => () => {
      onClose();
      router.push(href);
    };
    const wsName = new Map(workspaces.map((w) => [w.id, w.name]));
    const q = query.trim().toLowerCase();
    const match = (s: string) => !q || s.toLowerCase().includes(q);

    const pages: Item[] = [
      { id: "home", group: "Go to", label: "Home", icon: <HomeIcon />, run: go("/dashboard") },
      { id: "ask", group: "Go to", label: "Ask all documents", icon: <AskIcon />, run: go("/chat") },
      { id: "chats", group: "Go to", label: "Recent chats", icon: <ClockIcon />, run: go("/chats") },
      { id: "demo", group: "Go to", label: "Demo", icon: <PlayIcon />, run: go("/demo") },
      { id: "help", group: "Go to", label: "Help", icon: <HelpIcon />, run: go("/help") },
      { id: "settings", group: "Go to", label: "Settings", icon: <SettingsIcon />, run: go("/settings") },
      {
        id: "new-ws",
        group: "Go to",
        label: "Create a workspace",
        icon: <PlusIcon />,
        run: () => {
          onClose();
          onCreateWorkspace();
        },
      },
    ].filter((i) => match(i.label));

    const spaces: Item[] = workspaces
      .filter((w) => match(w.name))
      .map((w) => ({
        id: `ws-${w.id}`,
        group: "Workspaces",
        label: w.name,
        hint: `${w.document_count} ${w.document_count === 1 ? "document" : "documents"}`,
        icon: <WorkspaceDot color={w.color} className="mx-[4px]" />,
        run: go(`/workspaces/${w.id}`),
      }));

    const documents: Item[] = docs
      .filter((d) => match(d.filename))
      .slice(0, 8)
      .map((d) => ({
        id: `doc-${d.id}`,
        group: "Documents",
        label: d.filename,
        hint: (d.workspace_id && wsName.get(d.workspace_id)) || undefined,
        icon: <FileIcon />,
        run: go(`/documents/${d.id}`),
      }));

    const ask: Item[] = q
      ? [
          {
            id: "ask-q",
            group: "Ask",
            label: `Ask all documents: “${query.trim()}”`,
            icon: <AskIcon />,
            run: go(`/chat?q=${encodeURIComponent(query.trim())}`),
          },
        ]
      : [];

    return [...ask, ...pages, ...spaces, ...documents];
  }, [query, workspaces, docs, router, onClose, onCreateWorkspace]);

  const safeActive = Math.min(active, Math.max(items.length - 1, 0));

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${safeActive}"]`)?.scrollIntoView({ block: "nearest" });
  }, [safeActive]);

  if (!open || typeof document === "undefined") return null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((safeActive + 1) % Math.max(items.length, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((safeActive - 1 + items.length) % Math.max(items.length, 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      items[safeActive]?.run();
    } else if (e.key === "Escape") {
      onClose();
    }
  };

  let lastGroup = "";
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-start justify-center px-4 pt-[12vh]">
      <div className="absolute inset-0 animate-fade bg-black/60 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search and commands"
        className="relative w-full max-w-xl animate-pop overflow-hidden rounded-xl border border-line bg-surface shadow-[0_24px_80px_rgba(0,0,0,0.6)]"
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-2.5 border-b border-line-soft px-4">
          <SearchIcon className="text-fg-3" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            placeholder="Search documents and workspaces, or type a question…"
            aria-label="Search"
            className="h-12 flex-1 bg-transparent text-[14px] text-fg outline-none placeholder:text-fg-3"
          />
          <Kbd>Esc</Kbd>
        </div>
        <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-1.5" role="listbox">
          {items.length === 0 && <p className="px-3 py-8 text-center text-[13px] text-fg-3">No matches.</p>}
          {items.map((item, i) => {
            const heading = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <div key={item.id}>
                {heading && <div className="px-2.5 pb-1 pt-2.5 text-[11px] font-medium text-fg-3">{heading}</div>}
                <button
                  type="button"
                  role="option"
                  aria-selected={i === safeActive}
                  data-index={i}
                  onMouseMove={() => setActive(i)}
                  onClick={item.run}
                  className={`flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] ${
                    i === safeActive ? "bg-surface-3 text-fg" : "text-fg-2"
                  }`}
                >
                  <span className="shrink-0 text-fg-3">{item.icon}</span>
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.hint && <span className="shrink-0 text-[12px] text-fg-3">{item.hint}</span>}
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-4 border-t border-line-soft px-4 py-2 text-[11px] text-fg-3">
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> to move
          </span>
          <span className="flex items-center gap-1">
            <Kbd>↵</Kbd> to open
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
