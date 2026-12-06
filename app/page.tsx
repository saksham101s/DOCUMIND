import Link from "next/link";
import { Show, SignUpButton } from "@clerk/nextjs";
import HeroPreview from "@/components/marketing/HeroPreview";
import Reveal from "@/components/marketing/Reveal";
import SiteNav from "@/components/marketing/SiteNav";
import { Logo } from "@/components/ui/Logo";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { WorkspaceDot } from "@/components/ui/WorkspaceDot";
import { buttonClass } from "@/components/ui/button";
import {
  ArrowRightIcon,
  AskIcon,
  DownloadIcon,
  LayersIcon,
  QuoteIcon,
  ScanIcon,
  SearchIcon,
  ShieldIcon,
  FileIcon,
} from "@/components/ui/icons";

const FEATURES = [
  {
    icon: <QuoteIcon />,
    title: "Every answer is sourced",
    body: "Facts carry a small number. Click it and the document scrolls to the exact passage, highlighted.",
  },
  {
    icon: <LayersIcon />,
    title: "Workspaces",
    body: "Keep a course, a client or a project together, and ask one question across everything in it.",
  },
  {
    icon: <AskIcon />,
    title: "Follow-ups that make sense",
    body: "“What about the second one?” works. Each conversation remembers what you were talking about.",
  },
  {
    icon: <ScanIcon />,
    title: "Scanned PDFs too",
    body: "Pages without a text layer are read with OCR, so photocopies and scans become searchable.",
  },
  {
    icon: <FileIcon />,
    title: "Pages and headings",
    body: "PDF citations point to the page. Word documents point to the heading the passage sits under.",
  },
  {
    icon: <DownloadIcon />,
    title: "Take it with you",
    body: "Export any conversation, sources included, as Markdown for notes, reports or tickets.",
  },
];

const PIPELINE = [
  { name: "Extract", tech: "pdf-parse · mammoth · vision OCR", body: "Text from PDFs, Word and scans, by page or heading." },
  { name: "Chunk", tech: "~500 tokens, page-aware", body: "Overlapping passages that never cross a page boundary." },
  { name: "Embed", tech: "Voyage-3 · 1024-d", body: "Each passage becomes a vector in Postgres (pgvector)." },
  { name: "Retrieve", tech: "vector + full-text · RRF", body: "Meaning and exact terms, fused into one ranking." },
  { name: "Rerank", tech: "Voyage rerank-2", body: "A cross-encoder picks the passages that actually answer." },
  { name: "Answer", tech: "Nemotron via OpenRouter", body: "Streams an answer that may only use those passages." },
];

function PrimaryCta({ size = "lg" as const }) {
  return (
    <>
      <Show when="signed-out">
        <SignUpButton mode="modal" fallbackRedirectUrl="/dashboard">
          <button type="button" className={buttonClass("primary", size)}>
            Start free
          </button>
        </SignUpButton>
      </Show>
      <Show when="signed-in">
        <Link href="/dashboard" className={buttonClass("primary", size)}>
          Open DocuMind
        </Link>
      </Show>
    </>
  );
}

export default function WelcomePage() {
  return (
    <div className="relative min-h-dvh overflow-x-clip bg-bg">
      {/* faint top light */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[640px] bg-[radial-gradient(900px_420px_at_50%_-80px,rgba(255,255,255,0.07),transparent_70%)]"
      />
      <SiteNav />

      <main>
        {/* Hero */}
        <section className="relative mx-auto max-w-[1120px] px-5 pb-20 pt-16 text-center md:px-8 md:pt-24">
          <Link
            href="/demo"
            className="inline-flex animate-enter items-center gap-2 rounded-full border border-line bg-surface/60 py-1 pl-1 pr-3 text-[12.5px] text-fg-2 transition-colors hover:border-fg-3 hover:text-fg"
          >
            <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[11.5px] text-fg">New</span>
            Workspaces: ask across a whole project
            <ArrowRightIcon size={13} />
          </Link>
          <h1
            className="mx-auto mt-7 max-w-[980px] animate-enter text-balance text-[40px] font-semibold leading-[1.04] tracking-[-0.04em] md:text-[64px]"
            style={{ animationDelay: "60ms" }}
          >
            Answers from your documents.
            <br />
            <span className="text-fg-3">With the page to prove it.</span>
          </h1>
          <p
            className="mx-auto mt-6 max-w-[560px] animate-enter text-[16px] leading-relaxed text-fg-2 md:text-[17px]"
            style={{ animationDelay: "120ms" }}
          >
            Upload PDFs, Word files and notes, then ask in plain language. DocuMind answers only from what you uploaded, and
            every claim links to the passage it came from.
          </p>
          <div className="mt-8 flex animate-enter justify-center gap-2.5" style={{ animationDelay: "180ms" }}>
            <PrimaryCta />
            <Link href="/demo" className={buttonClass("secondary", "lg")}>
              Try the demo <ArrowRightIcon size={14} />
            </Link>
          </div>
          <p className="mt-4 animate-enter text-[12.5px] text-fg-3" style={{ animationDelay: "220ms" }}>
            The demo needs no account and takes about two minutes.
          </p>

          <div className="relative mx-auto mt-16 max-w-[1040px] animate-enter text-left" style={{ animationDelay: "280ms" }}>
            <HeroPreview />
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-16 border-t border-line-soft py-24">
          <div className="mx-auto max-w-[1120px] px-5 md:px-8">
            <Reveal>
              <p className="text-[13px] text-fg-3">How it works</p>
              <h2 className="mt-2 max-w-[560px] text-[30px] font-semibold leading-tight tracking-[-0.03em] md:text-[36px]">
                From a pile of files to an answer you can check.
              </h2>
            </Reveal>
            <ol className="mt-14 grid gap-5 md:grid-cols-3">
              <Reveal as="li" className="rounded-xl border border-line-soft bg-surface p-5">
                <StepLabel n={1} title="Upload into a workspace" />
                <p className="mt-2 text-[14px] leading-relaxed text-fg-2">Drop in PDFs, Word files or text. They’re indexed in the background in seconds.</p>
                <div className="mt-5 overflow-hidden rounded-lg border border-line-soft bg-bg">
                  {[
                    ["contract-v3.pdf", "ready"],
                    ["meeting-notes.docx", "processing"],
                  ].map(([f, s]) => (
                    <div key={f} className="flex items-center justify-between border-b border-line-soft px-3 py-2.5 last:border-b-0">
                      <span className="truncate text-[12.5px] text-fg-2">{f}</span>
                      <StatusBadge status={s!} />
                    </div>
                  ))}
                </div>
              </Reveal>
              <Reveal as="li" delay={80} className="rounded-xl border border-line-soft bg-surface p-5">
                <StepLabel n={2} title="Ask like you'd ask a colleague" />
                <p className="mt-2 text-[14px] leading-relaxed text-fg-2">One document, one workspace, or everything. Follow-ups remember the thread.</p>
                <div className="mt-5 flex items-center gap-2 rounded-lg border border-line bg-bg px-3 py-2.5 text-[12.5px] text-fg-2">
                  <SearchIcon size={14} className="text-fg-3" />
                  <span className="flex-1 truncate">When does the notice period start?</span>
                  <span className="flex items-center gap-1.5 rounded border border-line-soft px-1.5 py-0.5 text-[11px] text-fg-3">
                    <WorkspaceDot color="amber" /> Client A
                  </span>
                </div>
              </Reveal>
              <Reveal as="li" delay={160} className="rounded-xl border border-line-soft bg-surface p-5">
                <StepLabel n={3} title="Check the source in one click" />
                <p className="mt-2 text-[14px] leading-relaxed text-fg-2">Each fact is numbered. Click to see the passage, highlighted in the document.</p>
                <div className="mt-5 rounded-lg border border-line-soft bg-bg px-3 py-2.5">
                  <p className="text-[12.5px] text-fg-2">
                    <span className="mr-2 font-mono text-fg-3">1</span>contract-v3 · p. 7
                  </p>
                  <p className="mt-1 text-[12px] leading-relaxed text-fg-3">
                    “…the notice period begins on the first day of the month following written notice…”
                  </p>
                </div>
              </Reveal>
            </ol>
          </div>
        </section>

        {/* Features */}
        <section id="product" className="scroll-mt-16 border-t border-line-soft py-24">
          <div className="mx-auto max-w-[1120px] px-5 md:px-8">
            <Reveal>
              <p className="text-[13px] text-fg-3">Product</p>
              <h2 className="mt-2 max-w-[620px] text-[30px] font-semibold leading-tight tracking-[-0.03em] md:text-[36px]">
                Built around the citation, not the chat box.
              </h2>
              <p className="mt-4 max-w-[560px] text-[15px] leading-relaxed text-fg-2">
                An answer you can’t check isn’t worth much. Everything in DocuMind is designed so you can see where each claim
                came from, and when the documents don’t say, it tells you so.
              </p>
            </Reveal>
            <div className="mt-14 grid gap-px overflow-hidden rounded-xl border border-line-soft bg-line-soft sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f, i) => (
                <Reveal
                  key={f.title}
                  delay={(i % 3) * 60}
                  className="bg-bg p-6"
                >
                  <span className="text-fg-2">{f.icon}</span>
                  <h3 className="mt-4 text-[15px] font-medium">{f.title}</h3>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-fg-3">{f.body}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Under the hood */}
        <section id="under-the-hood" className="scroll-mt-16 border-t border-line-soft py-24">
          <div className="mx-auto max-w-[1120px] px-5 md:px-8">
            <Reveal>
              <p className="text-[13px] text-fg-3">Under the hood</p>
              <h2 className="mt-2 max-w-[620px] text-[30px] font-semibold leading-tight tracking-[-0.03em] md:text-[36px]">
                Retrieval-augmented generation, done carefully.
              </h2>
              <p className="mt-4 max-w-[600px] text-[15px] leading-relaxed text-fg-2">
                The model never sees your whole library. For each question, DocuMind finds the handful of passages that matter,
                then asks the model to answer from those alone and cite them.
              </p>
            </Reveal>
            <ol className="mt-14 grid gap-px overflow-hidden rounded-xl border border-line-soft bg-line-soft sm:grid-cols-2 lg:grid-cols-6">
              {PIPELINE.map((p, i) => (
                <Reveal as="li" key={p.name} delay={i * 50} className="bg-bg p-5">
                  <span className="font-mono text-[11px] text-fg-3">{String(i + 1).padStart(2, "0")}</span>
                  <h3 className="mt-3 text-[15px] font-medium">{p.name}</h3>
                  <p className="mt-1 font-mono text-[11px] leading-relaxed text-fg-3">{p.tech}</p>
                  <p className="mt-3 text-[13px] leading-relaxed text-fg-2">{p.body}</p>
                </Reveal>
              ))}
            </ol>
            <Reveal className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[12.5px] text-fg-3">
              <span>Next.js 16 · React 19</span>
              <span>Postgres + pgvector</span>
              <span>Clerk auth</span>
              <span>Private object storage</span>
              <span>Unit, route and end-to-end tests</span>
            </Reveal>
          </div>
        </section>

        {/* Security */}
        <section id="security" className="scroll-mt-16 border-t border-line-soft py-24">
          <div className="mx-auto grid max-w-[1120px] gap-12 px-5 md:grid-cols-[1fr_1.4fr] md:px-8">
            <Reveal>
              <span className="text-fg-2">
                <ShieldIcon size={20} />
              </span>
              <h2 className="mt-4 text-[26px] font-semibold leading-tight tracking-[-0.03em]">Your documents stay yours.</h2>
            </Reveal>
            <dl className="grid gap-8 sm:grid-cols-2">
              {[
                ["Private by default", "Files live in a private bucket and are only served to you through short-lived signed links."],
                ["Scoped to your account", "Every search and every chat is filtered to your own documents, checked on the server."],
                ["Grounded answers", "If the passages don't contain the answer, DocuMind says the documents don't cover it."],
                ["Not used for training", "What you upload is used to answer your questions, nothing else."],
              ].map(([t, b], i) => (
                <Reveal key={t} delay={i * 60}>
                  <dt className="text-[15px] font-medium">{t}</dt>
                  <dd className="mt-1.5 text-[14px] leading-relaxed text-fg-3">{b}</dd>
                </Reveal>
              ))}
            </dl>
          </div>
        </section>

        {/* CTA */}
        <section className="border-t border-line-soft py-24">
          <Reveal className="mx-auto max-w-[720px] px-5 text-center">
            <h2 className="text-[32px] font-semibold leading-tight tracking-[-0.035em] md:text-[40px]">
              Your documents already have the answers.
            </h2>
            <p className="mt-4 text-[15px] text-fg-2">Upload one and ask it something. It takes less than a minute.</p>
            <div className="mt-8 flex justify-center gap-2.5">
              <PrimaryCta />
              <Link href="/demo" className={buttonClass("ghost", "lg")}>
                Watch the demo first
              </Link>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-line-soft">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-4 px-5 py-8 text-[13px] text-fg-3 md:flex-row md:items-center md:justify-between md:px-8">
          <span className="text-fg-2">
            <Logo />
          </span>
          <nav className="flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/demo" className="hover:text-fg">Demo</Link>
            <a href="#how" className="hover:text-fg">How it works</a>
            <a href="#under-the-hood" className="hover:text-fg">Under the hood</a>
            <a href="#security" className="hover:text-fg">Security</a>
          </nav>
          <span>© 2026 DocuMind</span>
        </div>
      </footer>
    </div>
  );
}

function StepLabel({ n, title }: { n: number; title: string }) {
  return (
    <h3 className="flex items-center gap-2.5 text-[15px] font-medium">
      <span className="grid size-5 place-items-center rounded-full border border-line font-mono text-[10.5px] text-fg-2">{n}</span>
      {title}
    </h3>
  );
}
