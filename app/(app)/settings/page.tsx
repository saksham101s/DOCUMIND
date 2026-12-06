import type { Metadata } from "next";
import AccountPanel from "@/components/app/AccountPanel";
import { PageHeader } from "@/components/app/PageHeader";
import { CHAT_MODEL } from "@/lib/llm";
import { freeQuota } from "@/lib/llm";
import { queryOne } from "@/lib/db";
import { dailyLimits } from "@/lib/limits";
import { requirePageUser } from "@/lib/page-auth";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requirePageUser();
  const limits = dailyLimits();
  const [usage, totals, quota] = await Promise.all([
    queryOne<{ questions: number; uploads: number }>(
      `SELECT
         (SELECT count(*)::int FROM messages m JOIN chats c ON c.id = m.chat_id
           WHERE c.user_id = $1 AND m.role = 'user' AND m.created_at > NOW() - INTERVAL '24 hours') AS questions,
         (SELECT count(*)::int FROM documents WHERE user_id = $1 AND created_at > NOW() - INTERVAL '24 hours') AS uploads`,
      [user.id],
    ),
    queryOne<{ documents: number; workspaces: number; chunks: number }>(
      `SELECT count(*)::int AS documents,
              (SELECT count(*)::int FROM workspaces WHERE user_id = $1) AS workspaces,
              (SELECT count(*)::int FROM document_chunks c JOIN documents d ON d.id = c.document_id WHERE d.user_id = $1) AS chunks
       FROM documents WHERE user_id = $1`,
      [user.id],
    ),
    freeQuota(),
  ]);

  return (
    <>
      <PageHeader crumbs={[{ label: "Settings" }]} />
      <div className="mx-auto w-full max-w-[880px] px-5 pb-16 pt-10 md:px-8">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Settings</h1>

        <section className="mt-8" aria-labelledby="usage">
          <h2 id="usage" className="text-[14px] font-medium">Usage</h2>
          <p className="mt-1 text-[13px] text-fg-3">Limits reset on a rolling 24-hour window.</p>
          <div className="mt-4 grid gap-px overflow-hidden rounded-xl border border-line-soft bg-line-soft sm:grid-cols-3">
            <Meter label="Questions today" used={usage?.questions ?? 0} limit={limits.questions} />
            <Meter label="Uploads today" used={usage?.uploads ?? 0} limit={limits.uploads} />
            {quota ? (
              <Meter label="Shared AI requests today" used={quota.used} limit={quota.limit} note="Resets 00:00 UTC" />
            ) : (
              <Stat label="Shared AI requests" value="—" note="Not available" />
            )}
          </div>
          <div className="mt-px grid gap-px overflow-hidden rounded-xl border border-line-soft bg-line-soft sm:grid-cols-3">
            <Stat label="Documents" value={String(totals?.documents ?? 0)} />
            <Stat label="Workspaces" value={String(totals?.workspaces ?? 0)} />
            <Stat label="Searchable passages" value={String(totals?.chunks ?? 0)} />
          </div>
          <p className="mt-3 text-[12.5px] text-fg-3">
            Answers are written by <span className="font-mono text-fg-2">{CHAT_MODEL}</span>; search uses Voyage embeddings with
            hybrid keyword + vector retrieval.
          </p>
        </section>

        <section className="mt-12" aria-labelledby="account">
          <h2 id="account" className="text-[14px] font-medium">Account</h2>
          <div className="mt-4">
            <AccountPanel />
          </div>
        </section>
      </div>
    </>
  );
}

function Meter({ label, used, limit, note }: { label: string; used: number; limit: number; note?: string }) {
  const pct = Math.min(100, Math.round((used / Math.max(limit, 1)) * 100));
  return (
    <div className="bg-surface p-4">
      <p className="text-[12.5px] text-fg-3">{label}</p>
      <p className="mt-1 text-[20px] font-semibold tabular-nums tracking-[-0.02em]">
        {used}
        <span className="text-[14px] font-normal text-fg-3"> / {limit}</span>
      </p>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-3">
        <div className={`h-full rounded-full ${pct >= 90 ? "bg-bad" : pct >= 70 ? "bg-warn" : "bg-fg-2"}`} style={{ width: `${pct}%` }} />
      </div>
      {note && <p className="mt-2 text-[11.5px] text-fg-3">{note}</p>}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="bg-surface p-4">
      <p className="text-[12.5px] text-fg-3">{label}</p>
      <p className="mt-1 text-[20px] font-semibold tabular-nums tracking-[-0.02em]">{value}</p>
      {note && <p className="mt-2 text-[11.5px] text-fg-3">{note}</p>}
    </div>
  );
}
