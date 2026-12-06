import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app/PageHeader";
import { Kbd } from "@/components/ui/Kbd";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Help" };

const FAQ = [
  {
    q: "What can I upload?",
    a: "PDF, Word (.docx) and plain-text files up to 25 MB. Scanned PDFs without a text layer are read with OCR (up to 20 pages).",
  },
  {
    q: "What's a workspace?",
    a: "A folder for related documents, such as a course, a client or a project. Every document lives in exactly one workspace, and you can ask questions across a whole workspace at once. Uploads go to General unless you upload from inside another workspace.",
  },
  {
    q: "How do I check where an answer came from?",
    a: "Answers mark each fact with a small number. Click it, or a row under Sources, to see the passage. In the document view it scrolls the document to that passage and highlights it.",
  },
  {
    q: "Why does an answer say the document doesn't cover something?",
    a: "DocuMind only answers from your documents. If the passages it finds don't contain the answer, it says so instead of guessing. Try rephrasing with words the document is likely to use.",
  },
  {
    q: "Do follow-up questions work?",
    a: "Yes. Each conversation remembers its recent turns, so you can ask “what about the second one?” and it knows what you mean.",
  },
  {
    q: "Is my data private?",
    a: "Files are stored in a private bucket and only served to you through short-lived links. Every query is scoped to your account. Nothing you upload is used to train models.",
  },
  {
    q: "Why did I hit a limit?",
    a: "There are daily limits on questions and uploads to keep the shared AI and search quotas fair. Settings shows how much you've used.",
  },
];

export default function HelpPage() {
  return (
    <>
      <PageHeader crumbs={[{ label: "Help" }]} />
      <div className="mx-auto w-full max-w-[760px] px-5 pb-16 pt-10 md:px-8">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Help</h1>
        <p className="mt-1 text-[14px] text-fg-2">
          New here? The{" "}
          <Link href="/demo" className="text-fg underline underline-offset-2">
            two-minute demo
          </Link>{" "}
          walks through the whole flow with a sample document.
        </p>

        <section className="mt-10" aria-labelledby="faq">
          <h2 id="faq" className="text-[14px] font-medium">Questions</h2>
          <div className="mt-3 divide-y divide-line-soft overflow-hidden rounded-xl border border-line-soft">
            {FAQ.map((item) => (
              <details key={item.q} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3.5 text-[14px] text-fg transition-colors hover:bg-surface [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <span aria-hidden="true" className="text-fg-3 transition-transform duration-200 group-open:rotate-45">+</span>
                </summary>
                <p className="px-4 pb-4 text-[14px] leading-relaxed text-fg-2">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mt-10" aria-labelledby="keys">
          <h2 id="keys" className="text-[14px] font-medium">Keyboard shortcuts</h2>
          <dl className="mt-3 divide-y divide-line-soft overflow-hidden rounded-xl border border-line-soft text-[14px]">
            {[
              ["Search, jump to a document, or ask", ["⌘", "K"]],
              ["Send a question", ["↵"]],
              ["New line in a question", ["⇧", "↵"]],
              ["Close a dialog or menu", ["Esc"]],
            ].map(([label, keys]) => (
              <div key={label as string} className="flex items-center justify-between px-4 py-3">
                <dt className="text-fg-2">{label}</dt>
                <dd className="flex gap-1">
                  {(keys as string[]).map((k) => (
                    <Kbd key={k}>{k}</Kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <div className="mt-10 flex gap-2">
          <Link href="/demo" className={buttonClass("secondary")}>Open the demo</Link>
          <Link href="/dashboard" className={buttonClass("ghost")}>Back to Home</Link>
        </div>
      </div>
    </>
  );
}
