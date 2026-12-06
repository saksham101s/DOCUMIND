"use client";

import { useClerk, useUser } from "@clerk/nextjs";
import { buttonClass } from "@/components/ui/button";

/** Account summary; profile, email and security settings open in Clerk's own dialog. */
export default function AccountPanel() {
  const { user } = useUser();
  const { openUserProfile, signOut } = useClerk();
  const email = user?.primaryEmailAddress?.emailAddress;
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-line-soft bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        {user?.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.imageUrl} alt="" className="size-9 rounded-full" />
        ) : (
          <span className="size-9 rounded-full bg-surface-3" />
        )}
        <div className="min-w-0">
          <p className="truncate text-[14px] text-fg">{user?.fullName || user?.username || email || "Your account"}</p>
          {email && <p className="truncate text-[12.5px] text-fg-3">{email}</p>}
        </div>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => openUserProfile()} className={buttonClass("secondary")}>
          Manage account
        </button>
        <button type="button" onClick={() => signOut({ redirectUrl: "/" })} className={buttonClass("ghost")}>
          Sign out
        </button>
      </div>
    </div>
  );
}
