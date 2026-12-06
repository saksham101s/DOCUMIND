import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

/** Centered empty / not-ready message with an optional action. */
export function EmptyNotice({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: { label: string; href: string };
}) {
  return (
    <div className="mx-auto max-w-md px-6 py-24 text-center">
      <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
      <p className="mt-2 text-[14px] leading-relaxed text-fg-2">{body}</p>
      {action && (
        <Link href={action.href} className={buttonClass("secondary", "md", "mt-6")}>
          {action.label}
        </Link>
      )}
    </div>
  );
}
