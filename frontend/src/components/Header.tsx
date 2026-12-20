"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Menu, X, LogOut, User as UserIcon, LogIn } from "lucide-react";
import Logo from "./Logo";
import BackendStatus from "./BackendStatus";
import ByokKeyButton from "./ByokKeyButton";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";

const NAV = [
  { href: "/ask", label: "Ask" },
  { href: "/documents", label: "Library" },
  { href: "/upload", label: "Upload" },
];

export default function Header() {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { user, profile, signOut, loading } = useAuth();

  const handleLogout = async () => {
    setOpen(false);
    await signOut();
    router.replace("/login");
  };

  const displayName = profile?.full_name || user?.user_metadata?.full_name || user?.email?.split("@")[0] || "User";

  // Hide Header on the Welcome Screen (unauthenticated visitor on protected routes)
  const isAuthRoute = ["/login", "/signup", "/forgot-password", "/reset-password"].some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  );
  if (!loading && !user && !isAuthRoute) {
    return null;
  }

  return (
    <header className="sticky top-0 z-40 h-16 box-border border-b border-brass-400/40 bg-pak-900 text-white">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-2 px-4 sm:px-5">
        <Link href="/" className="flex min-w-0 items-center gap-2.5 sm:gap-3" onClick={() => setOpen(false)}>
          <Logo size={34} />
          <span className="min-w-0 leading-tight">
            <span className="block truncate font-display text-[15px] sm:text-[17px]">Legal Assistant</span>
            <span className="hidden sm:block text-[11px] font-semibold tracking-wider text-brass-300 uppercase">
              Universal Intelligence
            </span>
          </span>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          {NAV.map((n) => {
            const active = pathname === n.href || pathname.startsWith(n.href + "/");
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-md px-3.5 py-1.5 text-[15px] font-medium transition-colors",
                  active
                    ? "bg-white/12 text-brass-200"
                    : "text-white/85 hover:bg-white/8 hover:text-white"
                )}
              >
                {n.label}
              </Link>
            );
          })}

          {/* Direct Admin Console Link */}
          {user && (
            <Link
              href="/admin"
              aria-current={pathname.startsWith("/admin") ? "page" : undefined}
              className={cn(
                "rounded-md px-3.5 py-1.5 text-[15px] font-medium transition-colors",
                pathname.startsWith("/admin")
                  ? "bg-white/15 text-brass-200 font-semibold"
                  : "text-white/85 hover:bg-white/8 hover:text-white"
              )}
            >
              Admin Console
            </Link>
          )}

          <span className="mx-2 h-5 w-px bg-white/20" />
          <BackendStatus className="text-white/80" />
          <ByokKeyButton />

          {/* Auth Controls */}
          <span className="mx-2 h-5 w-px bg-white/20" />
          {!loading && (
            user ? (
              <div className="flex items-center gap-3">
                <Link
                  href="/admin"
                  className="flex items-center gap-1.5 text-xs font-medium text-brass-200 max-w-[140px] truncate hover:text-brass-300 transition-colors"
                  title={`${user.email || ""} - Open Admin Dashboard`}
                >
                  <UserIcon size={14} className="shrink-0" />
                  <span className="truncate">{displayName}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center gap-1.5 rounded-md border border-white/20 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-white/90 hover:bg-verdict/80 hover:border-verdict transition-colors"
                  title="Sign out"
                >
                  <LogOut size={13} />
                  <span>Logout</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  href="/login"
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                    pathname === "/login"
                      ? "bg-white/15 text-brass-200"
                      : "text-white/90 hover:bg-white/10"
                  )}
                >
                  <LogIn size={13} />
                  <span>Sign in</span>
                </Link>
                <Link
                  href="/signup"
                  className="rounded-md bg-brass-300 px-3 py-1.5 text-xs font-semibold text-pak-950 hover:bg-brass-200 transition-colors"
                >
                  Sign up
                </Link>
              </div>
            )
          )}
        </nav>

        {/* Mobile menu button */}
        <div className="flex items-center gap-3 md:hidden">
          <BackendStatus className="text-white/80" />
          <button
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="rounded-md p-2 hover:bg-white/10"
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {/* Mobile Nav */}
      {open && (
        <nav className="border-t border-white/10 bg-pak-900 px-5 pb-5 pt-2 md:hidden" aria-label="Mobile">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              onClick={() => setOpen(false)}
              className="block rounded-md px-3 py-2.5 text-base font-medium text-white/90 hover:bg-white/10"
            >
              {n.label}
            </Link>
          ))}

          {user && (
            <Link
              href="/admin"
              onClick={() => setOpen(false)}
              className="block rounded-md px-3 py-2.5 text-base font-medium text-brass-300 bg-white/10 hover:bg-white/15"
            >
              Admin Console (Roles &amp; Permissions)
            </Link>
          )}

          <div className="mt-4 border-t border-white/10 pt-4">
            {!loading && (
              user ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 px-3 text-sm font-medium text-brass-200">
                    <UserIcon size={16} className="shrink-0" />
                    <span className="min-w-0 break-all">{displayName} ({user.email})</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-verdict/80 px-4 py-2.5 text-sm font-semibold text-white hover:bg-verdict"
                  >
                    <LogOut size={16} />
                    <span>Logout</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href="/login"
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-white/20 px-3 py-2 text-center text-sm font-medium text-white hover:bg-white/10"
                  >
                    <LogIn size={15} /> Sign in
                  </Link>
                  <Link
                    href="/signup"
                    onClick={() => setOpen(false)}
                    className="rounded-lg bg-brass-300 px-3 py-2 text-center text-sm font-medium text-pak-950 hover:bg-brass-200"
                  >
                    Sign up
                  </Link>
                </div>
              )
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
