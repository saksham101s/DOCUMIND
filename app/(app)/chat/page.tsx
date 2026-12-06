import type { Metadata } from "next";
import ChatPanel from "@/components/ChatPanel";
import { EmptyNotice } from "@/components/app/EmptyNotice";
import { PageHeader } from "@/components/app/PageHeader";
import { isUuid } from "@/lib/api";
import { queryOne } from "@/lib/db";
import { requirePageUser } from "@/lib/page-auth";

export const metadata: Metadata = { title: "Ask all documents" };

type Props = { searchParams: Promise<{ q?: string; chat?: string }> };

/** Library chat: one question across every ready document. */
export default async function AskAllPage({ searchParams }: Props) {
  const user = await requirePageUser();
  const { q, chat } = await searchParams;
  const stats = await queryOne<{ ready: number }>(
    `SELECT count(*)::int AS ready FROM documents WHERE user_id = $1 AND status = 'ready'`,
    [user.id],
  );
  const ready = stats?.ready ?? 0;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        crumbs={[{ label: "Ask all documents" }]}
        actions={<span className="text-[12.5px] text-fg-3">{ready} {ready === 1 ? "document" : "documents"}</span>}
      />
      {ready === 0 ? (
        <EmptyNotice
          title="Nothing to search yet"
          body="Upload a document and wait for it to show Ready, then ask questions across everything you've uploaded."
          action={{ label: "Go to Home", href: "/dashboard" }}
        />
      ) : (
        <div className="min-h-0 flex-1">
          <ChatPanel
            scope={{ kind: "library" }}
            initialQuestion={typeof q === "string" ? q.slice(0, 4000) : null}
            initialChatId={isUuid(chat) ? chat : null}
          />
        </div>
      )}
    </div>
  );
}
