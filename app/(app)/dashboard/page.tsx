import type { Metadata } from "next";
import { currentUser } from "@clerk/nextjs/server";
import HomeView from "@/components/app/HomeView";
import { PageHeader } from "@/components/app/PageHeader";
import { DOCUMENT_COLUMNS, type DocumentRow } from "@/app/api/documents/route";
import { query, queryOne } from "@/lib/db";
import { requirePageUser } from "@/lib/page-auth";
import { chatLink, recentChats } from "@/lib/recent-chats";
import { listWorkspaces } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Home" };

export default async function HomePage() {
  const user = await requirePageUser();
  const [workspaces, chats, documents, asked, clerkUser] = await Promise.all([
    listWorkspaces(user.id),
    recentChats(user.id, 5),
    query<DocumentRow>(`SELECT ${DOCUMENT_COLUMNS} FROM documents WHERE user_id = $1 ORDER BY created_at DESC`, [user.id]),
    queryOne<{ n: number }>(
      `SELECT count(*)::int AS n FROM messages m JOIN chats c ON c.id = m.chat_id WHERE c.user_id = $1 AND m.role = 'user'`,
      [user.id],
    ),
    currentUser(),
  ]);

  return (
    <>
      <PageHeader crumbs={[{ label: "Home" }]} />
      <HomeView
        userName={clerkUser?.firstName || clerkUser?.username || "there"}
        workspaces={workspaces.map(({ id, name, color, is_default, ready_count }) => ({ id, name, color, is_default, ready_count }))}
        recentChats={chats.map((c) => ({ id: c.id, title: c.title, created_at: c.created_at, ...chatLink(c) }))}
        questionsAsked={asked?.n ?? 0}
        initialDocuments={documents}
      />
    </>
  );
}
