"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  width?: string;
};

/** Accessible modal: Esc / backdrop closes, focus moves inside and returns afterwards. */
export function Dialog({ open, onClose, title, description, children, footer, width = "max-w-md" }: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    queueMicrotask(() => {
      const target = panelRef.current?.querySelector<HTMLElement>("[data-autofocus], input, textarea, button");
      target?.focus();
    });
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-start justify-center px-4 pt-[14vh]">
      <div className="absolute inset-0 animate-fade bg-black/60 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative w-full ${width} animate-pop rounded-xl border border-line bg-surface shadow-[0_24px_80px_rgba(0,0,0,0.6)]`}
      >
        <div className="px-5 pt-5">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
          {description && <p className="mt-1 text-[13px] leading-relaxed text-fg-2">{description}</p>}
        </div>
        {children && <div className="px-5 pt-4">{children}</div>}
        {footer && <div className="mt-5 flex justify-end gap-2 border-t border-line-soft px-5 py-3">{footer}</div>}
        {!footer && <div className="h-5" />}
      </div>
    </div>,
    document.body,
  );
}
