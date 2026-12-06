"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { WorkspaceDot } from "@/components/ui/WorkspaceDot";
import { AskIcon, FileIcon, TrashIcon, LayersIcon } from "@/components/ui/icons";
import { shortDate } from "@/components/ChatPanel";

type Item = {
  id: string;
  title: string | null;
  created_at: string;
  question_count: number;
  href: string;
  scopeLabel: string;
  scopeColor?: string;
};

function bucket(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = (startOf(today) - startOf(d)) / 86_400_000;
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return "This week";
  return "Earlier";
}

export default function RecentChatsList({ chats: initial }: { chats: Item[] }) {
  const router = useRouter();
  const [chats, setChats] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  const remove = async (id: string) => {
    const before = chats;
    setChats((c) => c.filter((x) => x.id !== id));
    const res = await fetch(`/api/chats/${id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      setChats(before);
      setError("Could not delete that chat. Try again.");
    } else {
      router.refresh();
    }
  };

  if (chats.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line px-6 py-14 text-center">
        <p className="text-[14px] text-fg">No chats yet</p>
        <p className="mt-1 text-[13px] text-fg-3">Open a document or a workspace and ask a question. It will show up here.</p>
      </div>
    );
  }

  const groups: { label: string; items: Item[] }[] = [];
  for (const c of chats) {
    const label = bucket(c.created_at);
    const g = groups.find((x) => x.label === label);
    if (g) g.items.push(c);
    else groups.push({ label, items: [c] });
  }

  return (
    <div className="space-y-8">
      {error && <p role="alert" className="text-[13px] text-bad">{error}</p>}
      {groups.map((g) => (
        <section key={g.label}>
          <h2 className="mb-2 text-[12px] font-medium text-fg-3">{g.label}</h2>
          <ul className="divide-y divide-line-soft overflow-hidden rounded-xl border border-line-soft">
            {g.items.map((c) => (
              <li key={c.id} className="group flex items-center transition-colors hover:bg-surface">
                <Link href={c.href} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3">
                  <span className="text-fg-3">
                    {c.href.startsWith("/documents") ? <FileIcon /> : c.href.startsWith("/workspaces") ? <LayersIcon /> : <AskIcon />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] text-fg">{c.title || "Untitled"}</span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-fg-3">
                      {c.scopeColor && <WorkspaceDot color={c.scopeColor} />}
                      <span className="truncate">{c.scopeLabel}</span>
                      <span>·</span>
                      <span>
                        {c.question_count} {c.question_count === 1 ? "question" : "questions"}
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0 text-[12.5px] text-fg-3">{shortDate(c.created_at)}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => remove(c.id)}
                  aria-label={`Delete chat ${c.title ?? ""}`}
                  className="mr-2 grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-fg-3 opacity-0 transition-opacity hover:bg-surface-3 hover:text-bad focus:opacity-100 group-hover:opacity-100"
                >
                  <TrashIcon size={14} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
