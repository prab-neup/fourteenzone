"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { buttonClasses } from "@/components/ui/button";

const customerLinks = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/services", label: "Services" },
  { href: "/bookings", label: "My bookings" },
];

const adminLinks = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/bookings", label: "Bookings" },
  { href: "/admin/services", label: "Services" },
  { href: "/admin/users", label: "Users" },
];

const publicLinks = [{ href: "/services", label: "Services" }];

function Logo() {
  return (
    <>
      <span className="grid size-8 place-items-center rounded-lg bg-brand-600 text-sm text-white">SH</span>
      ServiceHub
    </>
  );
}

/** Same footprint as the real navbar, rendered while it waits for the URL. */
export function NavbarFallback() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90">
      <div className="mx-auto flex h-16 max-w-6xl items-center px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold text-slate-900">
          <Logo />
        </Link>
      </div>
    </header>
  );
}

export function Navbar() {
  const { user, status, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const links = user ? (user.role === "ADMIN" ? adminLinks : customerLinks) : publicLinks;
  const isActive = (href: string) =>
    href === "/admin" || href === "/dashboard" ? pathname === href : pathname.startsWith(href);

  const onLogout = () => {
    logout();
    setOpen(false);
    router.push("/login");
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2 font-semibold text-slate-900">
            <Logo />
            {user?.role === "ADMIN" && (
              <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-white uppercase">
                Admin
              </span>
            )}
          </Link>
          <nav className="hidden gap-1 md:flex">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={clsx(
                  "rounded-md px-3 py-2 text-sm font-medium",
                  isActive(l.href) ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:text-slate-900",
                )}
              >
                {l.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="hidden items-center gap-3 md:flex">
          {status === "loading" ? null : user ? (
            <>
              <span className="text-sm text-slate-600">{user.full_name}</span>
              <button onClick={onLogout} className={buttonClasses("secondary", "sm")}>
                Log out
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className={buttonClasses("ghost", "sm")}>
                Log in
              </Link>
              <Link href="/register" className={buttonClasses("primary", "sm")}>
                Sign up
              </Link>
            </>
          )}
        </div>

        <button
          className="rounded-md p-2 text-slate-600 hover:bg-slate-100 md:hidden"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label="Toggle menu"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="size-6">
            {open ? (
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
            )}
          </svg>
        </button>
      </div>

      {open && (
        <div className="border-t border-slate-200 px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-1">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className={clsx(
                  "rounded-md px-3 py-2 text-sm font-medium",
                  isActive(l.href) ? "bg-slate-100 text-slate-900" : "text-slate-600",
                )}
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="mt-3 border-t border-slate-200 pt-3">
            {user ? (
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-600">{user.full_name}</span>
                <button onClick={onLogout} className={buttonClasses("secondary", "sm")}>
                  Log out
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Link href="/login" onClick={() => setOpen(false)} className={buttonClasses("secondary", "sm", "flex-1")}>
                  Log in
                </Link>
                <Link href="/register" onClick={() => setOpen(false)} className={buttonClasses("primary", "sm", "flex-1")}>
                  Sign up
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
