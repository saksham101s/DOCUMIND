"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Show, SignInButton, SignUpButton } from "@clerk/nextjs";
import { Logo } from "@/components/ui/Logo";
import { buttonClass } from "@/components/ui/button";

const LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#product", label: "Product" },
  { href: "#under-the-hood", label: "Under the hood" },
  { href: "/demo", label: "Demo" },
];

export default function SiteNav() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-50 border-b transition-colors duration-200 ${
        scrolled ? "border-line-soft bg-bg/80 backdrop-blur-md" : "border-transparent bg-transparent"
      }`}
    >
      <nav className="mx-auto flex h-14 max-w-[1120px] items-center justify-between px-5 md:px-8">
        <Link href="/" className="text-[15px]">
          <Logo />
        </Link>
        <div className="hidden items-center gap-7 text-[13.5px] text-fg-2 md:flex">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="transition-colors hover:text-fg">
              {l.label}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <Show when="signed-out">
            <SignInButton mode="modal" fallbackRedirectUrl="/dashboard">
              <button type="button" className={buttonClass("ghost")}>
                Sign in
              </button>
            </SignInButton>
            <SignUpButton mode="modal" fallbackRedirectUrl="/dashboard">
              <button type="button" className={buttonClass("primary")}>
                Get started
              </button>
            </SignUpButton>
          </Show>
          <Show when="signed-in">
            <Link href="/dashboard" className={buttonClass("primary")}>
              Open DocuMind
            </Link>
          </Show>
        </div>
      </nav>
    </header>
  );
}
