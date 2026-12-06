import Link from "next/link";
import { ChevronRightIcon } from "@/components/ui/icons";

export type Crumb = { label: string; href?: string };

/** Sticky top bar for app pages: breadcrumbs on the left, actions on the right. */
export function PageHeader({ crumbs, actions }: { crumbs: Crumb[]; actions?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line-soft bg-bg/85 px-5 backdrop-blur-md md:px-6">
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[13px]">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <span key={`${c.label}-${i}`} className="flex min-w-0 items-center gap-1.5">
              {i > 0 && <ChevronRightIcon size={13} className="shrink-0 text-fg-3" />}
              {c.href && !last ? (
                <Link href={c.href} className="truncate text-fg-3 transition-colors hover:text-fg">
                  {c.label}
                </Link>
              ) : (
                <span className={`truncate ${last ? "font-medium text-fg" : "text-fg-3"}`}>{c.label}</span>
              )}
            </span>
          );
        })}
      </nav>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}
