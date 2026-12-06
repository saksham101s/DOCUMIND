"use client";

import { useEffect, useRef, useState } from "react";

export type MenuItem =
  | { label: string; icon?: React.ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean }
  | { separator: true }
  | { heading: string };

/** Small dropdown menu anchored to its trigger. Closes on outside click, Esc, or selection. */
export function Menu({
  trigger,
  items,
  align = "right",
  label,
}: {
  trigger: React.ReactNode;
  items: MenuItem[];
  align?: "left" | "right";
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className="grid size-7 cursor-pointer place-items-center rounded-md text-fg-3 transition-colors hover:bg-surface-3 hover:text-fg"
      >
        {trigger}
      </button>
      {open && (
        <div
          role="menu"
          className={`absolute top-full z-50 mt-1 min-w-[190px] animate-pop rounded-lg border border-line bg-surface-2 p-1 shadow-[0_12px_40px_rgba(0,0,0,0.5)] ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {items.map((item, i) =>
            "separator" in item ? (
              <div key={i} className="my-1 h-px bg-line-soft" />
            ) : "heading" in item ? (
              <div key={i} className="px-2 pb-1 pt-1.5 text-[11px] text-fg-3">
                {item.heading}
              </div>
            ) : (
              <button
                key={i}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(false);
                  item.onSelect();
                }}
                className={`flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left text-[13px] transition-colors disabled:cursor-default disabled:opacity-40 ${
                  item.danger ? "text-bad hover:bg-bad/10" : "text-fg-2 hover:bg-surface-3 hover:text-fg"
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
