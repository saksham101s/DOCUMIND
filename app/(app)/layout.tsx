import { currentUser } from "@clerk/nextjs/server";
import AppShell from "@/components/app/AppShell";
import { requirePageUser } from "@/lib/page-auth";
import { listWorkspaces } from "@/lib/workspaces";

/** Signed-in app: sidebar + command palette around every page in this group. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();
  const [workspaces, clerkUser] = await Promise.all([listWorkspaces(user.id), currentUser()]);
  const userName = clerkUser?.firstName || clerkUser?.username || user.email.split("@")[0] || "Account";

  return (
    <AppShell
      workspaces={workspaces.map(({ id, name, color, is_default, document_count }) => ({
        id,
        name,
        color,
        is_default,
        document_count,
      }))}
      userName={userName}
    >
      {children}
    </AppShell>
  );
}
