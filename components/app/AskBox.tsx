"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { WorkspaceDot } from "@/components/ui/WorkspaceDot";
import { ArrowUpIcon, SearchIcon } from "@/components/ui/icons";

export type AskTarget = { label: string; href: string; color?: string };

/** One-line question box that opens the right chat with the question pre-sent. */
export default function AskBox({
  targets,
  placeholder,
  disabledReason,
}: {
  targets: AskTarget[];
  placeholder: string;
  /** When set, the box is disabled and this explains why. */
  disabledReason?: string;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [target, setTarget] = useState(0);
  const disabled = Boolean(disabledReason);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const question = q.trim();
    const t = targets[target];
    if (!question || !t || disabled) return;
    router.push(`${t.href}?q=${encodeURIComponent(question)}`);
  };

  return (
    <form onSubmit={submit}>
      <div
        className={`flex items-center gap-2 rounded-xl border border-line bg-surface py-1.5 pl-3.5 pr-1.5 transition-colors focus-within:border-fg-3 ${
          disabled ? "opacity-60" : ""
        }`}
      >
        <SearchIcon className="shrink-0 text-fg-3" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder}
          aria-label="Ask a question"
          disabled={disabled}
          className="h-9 min-w-0 flex-1 bg-transparent text-[14px] text-fg outline-none placeholder:text-fg-3"
        />
        {targets.length > 1 && (
          <label className="relative hidden items-center gap-1.5 rounded-md border border-line-soft px-2 text-[12px] text-fg-2 sm:flex">
            {targets[target]?.color && <WorkspaceDot color={targets[target]!.color!} />}
            <select
              value={target}
              onChange={(e) => setTarget(Number(e.target.value))}
              aria-label="Where to search"
              disabled={disabled}
              className="h-7 cursor-pointer appearance-none bg-transparent pr-1 outline-none"
            >
              {targets.map((t, i) => (
                <option key={t.href} value={i} className="bg-surface-2">
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="submit"
          aria-label="Ask"
          disabled={!q.trim() || disabled}
          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg bg-accent text-accent-fg transition-opacity hover:bg-white disabled:opacity-30"
        >
          <ArrowUpIcon size={15} />
        </button>
      </div>
      {disabledReason && <p className="mt-2 text-[12.5px] text-fg-3">{disabledReason}</p>}
    </form>
  );
}
