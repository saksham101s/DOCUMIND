import type { Metadata } from "next";
import { PageHeader } from "@/components/app/PageHeader";
import RecentChatsList from "@/components/app/RecentChatsList";
import { requirePageUser } from "@/lib/page-auth";
import { chatLink, recentChats } from "@/lib/recent-chats";

export const metadata: Metadata = { title: "Recent chats" };

export default async function RecentChatsPage() {
  const user = await requirePageUser();
  const chats = await recentChats(user.id, 100);
  return (
    <>
      <PageHeader crumbs={[{ label: "Recent chats" }]} />
      <div className="mx-auto w-full max-w-[880px] px-5 pb-16 pt-10 md:px-8">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Recent chats</h1>
        <p className="mt-1 text-[14px] text-fg-2">Every conversation, across documents, workspaces and everything.</p>
        <div className="mt-6">
          <RecentChatsList
            chats={chats.map((c) => ({
              id: c.id,
              title: c.title,
              created_at: c.created_at,
              question_count: c.question_count,
              ...chatLink(c),
            }))}
          />
        </div>
      </div>
    </>
  );
}
