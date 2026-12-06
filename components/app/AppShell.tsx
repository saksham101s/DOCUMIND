"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { useCallback, useEffect, useState } from "react";
import { Kbd } from "@/components/ui/Kbd";
import { Logo } from "@/components/ui/Logo";
import { WorkspaceDot } from "@/components/ui/WorkspaceDot";
import {
  AskIcon,
  ClockIcon,
  CloseIcon,
  HelpIcon,
  HomeIcon,
  MenuIcon,
  PlayIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
} from "@/components/ui/icons";
import CommandPalette from "./CommandPalette";
import NewWorkspaceDialog from "./NewWorkspaceDialog";

export type ShellWorkspace = { id: string; name: string; color: string; is_default: boolean; document_count: number };

type AppShellProps = {
  workspaces: ShellWorkspace[];
  userName: string;
  children: React.ReactNode;
};

export default function AppShell({ workspaces, userName, children }: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  // Close the mobile drawer whenever the route changes.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setMobileOpen(false);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    const onCreate = () => setCreating(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("documind:new-workspace", onCreate);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("documind:new-workspace", onCreate);
    };
  }, []);

  const openCreate = useCallback(() => setCreating(true), []);

  const sidebar = (
    <nav aria-label="Main" className="flex h-full flex-col px-2 pb-2 pt-3">
      <div className="flex items-center justify-between px-2">
        <Link href="/dashboard" className="rounded-md text-[14px] text-fg">
          <Logo />
        </Link>
        <button
          type="button"
          className="grid size-7 cursor-pointer place-items-center rounded-md text-fg-3 hover:bg-surface-2 hover:text-fg md:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Close menu"
        >
          <CloseIcon />
        </button>
      </div>

      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        className="mx-1 mb-3 mt-4 flex h-8 cursor-pointer items-center gap-2 rounded-lg border border-line-soft bg-bg px-2.5 text-[13px] text-fg-3 transition-colors hover:border-line hover:text-fg-2"
      >
        <SearchIcon size={14} />
        <span className="flex-1 text-left">Search or jump to…</span>
        <Kbd>⌘K</Kbd>
      </button>

      <div className="space-y-px">
        <NavItem href="/dashboard" icon={<HomeIcon />} active={pathname === "/dashboard"}>
          Home
        </NavItem>
        <NavItem href="/chat" icon={<AskIcon />} active={pathname === "/chat"}>
          Ask all documents
        </NavItem>
        <NavItem href="/chats" icon={<ClockIcon />} active={pathname === "/chats"}>
          Recent chats
        </NavItem>
      </div>

      <div className="mt-5 flex items-center justify-between px-2.5 pb-1.5">
        <span className="text-[12px] font-medium text-fg-3">Workspaces</span>
        <button
          type="button"
          onClick={openCreate}
          aria-label="New workspace"
          className="grid size-5 cursor-pointer place-items-center rounded text-fg-3 transition-colors hover:bg-surface-2 hover:text-fg"
        >
          <PlusIcon size={14} />
        </button>
      </div>
      <div className="-mx-1 min-h-0 flex-1 space-y-px overflow-y-auto px-1">
        {workspaces.map((w) => (
          <NavItem
            key={w.id}
            href={`/workspaces/${w.id}`}
            icon={<WorkspaceDot color={w.color} className="mx-[4px]" />}
            active={pathname.startsWith(`/workspaces/${w.id}`)}
            count={w.document_count}
          >
            {w.name}
          </NavItem>
        ))}
        <button
          type="button"
          onClick={openCreate}
          className="flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-[13px] text-fg-3 transition-colors hover:bg-surface-2 hover:text-fg-2"
        >
          <PlusIcon size={15} />
          New workspace
        </button>
      </div>

      <div className="mt-3 space-y-px border-t border-line-soft pt-3">
        <NavItem href="/demo" icon={<PlayIcon />} active={false}>
          Demo
        </NavItem>
        <NavItem href="/help" icon={<HelpIcon />} active={pathname === "/help"}>
          Help
        </NavItem>
        <NavItem href="/settings" icon={<SettingsIcon />} active={pathname === "/settings"}>
          Settings
        </NavItem>
      </div>

      <div className="mt-2 flex items-center gap-2.5 rounded-lg px-2 py-2">
        <UserButton />
        <span className="min-w-0 truncate text-[13px] text-fg-2">{userName}</span>
      </div>
    </nav>
  );

  return (
    <div className="flex h-dvh overflow-hidden bg-bg">
      {/* Desktop sidebar */}
      <aside className="hidden w-[248px] shrink-0 border-r border-line-soft bg-bg-sunken md:block">{sidebar}</aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 animate-fade bg-black/60" onClick={() => setMobileOpen(false)} aria-hidden="true" />
          <aside className="absolute inset-y-0 left-0 w-[272px] animate-enter border-r border-line-soft bg-bg-sunken">
            {sidebar}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line-soft px-3 md:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            className="grid size-8 cursor-pointer place-items-center rounded-md text-fg-2 hover:bg-surface-2"
          >
            <MenuIcon />
          </button>
          <Link href="/dashboard" className="text-[14px]">
            <Logo />
          </Link>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} workspaces={workspaces} onCreateWorkspace={openCreate} />
      <NewWorkspaceDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

function NavItem({
  href,
  icon,
  active,
  count,
  children,
}: {
  href: string;
  icon: React.ReactNode;
  active: boolean;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`group flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors duration-100 ${
        active ? "bg-surface-2 text-fg" : "text-fg-2 hover:bg-surface hover:text-fg"
      }`}
    >
      <span className={`shrink-0 ${active ? "text-fg" : "text-fg-3 group-hover:text-fg-2"}`}>{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {count !== undefined && count > 0 && <span className="text-[11px] tabular-nums text-fg-3">{count}</span>}
    </Link>
  );
}
