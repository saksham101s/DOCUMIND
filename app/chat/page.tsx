import { UserButton } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import ChatPanel from "@/components/ChatPanel";
import { AuthError, requireDbUser } from "@/lib/auth";
import { queryOne } from "@/lib/db";

/** Library chat: ask one question across all of the user's ready documents. */
export default async function LibraryChatPage() {
  const { userId, redirectToSignIn } = await auth();
  if (!userId) return redirectToSignIn();

  let user;
  try {
    user = await requireDbUser();
  } catch (err) {
    if (err instanceof AuthError) redirect("/");
    throw err;
  }

  const stats = await queryOne<{ ready: string }>(
    `SELECT count(*) AS ready FROM documents WHERE user_id = $1 AND status = 'ready'`,
    [user.id],
  );
  const ready = Number(stats?.ready ?? 0);

  return (
    <main className="flex min-h-screen flex-col bg-ink text-white">
      <header className="shrink-0 border-b border-white/10 bg-ink/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <div className="min-w-0">
            <Link
              href="/dashboard"
              className="font-mono-label text-[10px] uppercase text-muted transition-colors hover:text-white"
            >
              ← Dashboard
            </Link>
            <p className="mt-1 font-mono-label text-xs uppercase text-marker">
              Library chat · {ready} {ready === 1 ? "document" : "documents"}
            </p>
          </div>
          <UserButton />
        </div>
      </header>
      {ready === 0 ? (
        <div className="mx-auto max-w-lg px-6 py-24 text-center">
          <p className="font-display text-xl">No ready documents yet</p>
          <p className="mt-3 text-sm text-muted">Upload a document and wait until it shows Ready, then come back.</p>
          <Link
            href="/dashboard"
            className="mt-8 inline-block rounded-full bg-marker px-6 py-3 font-mono-label text-sm uppercase text-ink-on-paper"
          >
            Back to dashboard
          </Link>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <ChatPanel documentId={null} documentName="your library" />
        </div>
      )}
    </main>
  );
}
