const LABEL: Record<string, string> = { queued: "Queued", processing: "Indexing", ready: "Ready", error: "Failed" };
const DOT: Record<string, string> = {
  queued: "bg-fg-3 animate-pulse-soft",
  processing: "bg-warn animate-pulse-soft",
  ready: "bg-ok",
  error: "bg-bad",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] text-fg-2">
      <span aria-hidden="true" className={`size-1.5 rounded-full ${DOT[status] ?? "bg-fg-3"}`} />
      {LABEL[status] ?? status}
    </span>
  );
}
