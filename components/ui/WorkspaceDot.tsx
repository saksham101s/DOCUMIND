const COLORS: Record<string, string> = {
  gray: "bg-ws-gray",
  blue: "bg-ws-blue",
  violet: "bg-ws-violet",
  green: "bg-ws-green",
  amber: "bg-ws-amber",
  rose: "bg-ws-rose",
};

export function WorkspaceDot({ color, className = "" }: { color: string; className?: string }) {
  return <span aria-hidden="true" className={`inline-block size-2 shrink-0 rounded-[3px] ${COLORS[color] ?? COLORS.gray} ${className}`} />;
}
