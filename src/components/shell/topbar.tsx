"use client";

/**
 * The shell's one navigation surface - redrawn to the reference.
 *
 * A white 72px bar on the cool grey page: brand mark and wordmark at the left,
 * the four destinations as icon+label pairs with an orange underline for the
 * current one, a search field, then the orange Post action and the account
 * cluster at the right. On phones the destinations become a tab bar along the
 * bottom edge, where a thumb already is.
 */
import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  Bell,
  Briefcase,
  CalendarDays,
  ChevronDown,
  Compass,
  Download,
  FileText,
  HardHat,
  LogOut,
  Plus,
  Search,
  Settings,
  User,
} from "lucide-react";
import { ThemeToggle } from "./theme-toggle";
import { qk } from "@/lib/queries";
import { appFetch } from "@/lib/api";
import { clearSession } from "@/lib/api/session";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/feedback";
import { toast } from "@/hooks/use-toast";
import { PwaInstallDialog } from "./pwa-install-dialog";

const PRIMARY = [
  { href: "/discover", label: "Discover", icon: Compass },
  { href: "/hirers", label: "Hirers", icon: Briefcase },
  { href: "/higher-as", label: "Higher As", icon: HardHat },
  { href: "/studio", label: "Portfolio", icon: FileText },
  { href: "/events", label: "Events", icon: CalendarDays },
];

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export function Topbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [accountOpen, setAccountOpen] = React.useState(false);
  const [confirmOut, setConfirmOut] = React.useState(false);
  const [installOpen, setInstallOpen] = React.useState(false);
  const [text, setText] = React.useState("");

  const profile = useQuery<{ identity?: { full_name?: string; name?: string; headline?: string; location?: string } }>({
    queryKey: qk.profile(),
    queryFn: () => appFetch("/profile", { _auth: true }),
    staleTime: 60_000,
  });
  // /auth/me wraps the account in `user`; reading `email` off the root silently
  // produced a "?" avatar for every account.
  const me = useQuery<{ user?: { email?: string; role?: string } }>({
    queryKey: qk.me(),
    queryFn: () => appFetch("/auth/me", { _auth: true }),
    staleTime: 60_000,
  });

  const email = me.data?.user?.email ?? "";
  const fullName = profile.data?.identity?.full_name?.trim() || profile.data?.identity?.name?.trim() || "";
  const initials =
    fullName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || (email.charAt(0) || "?").toUpperCase();
  const isReviewer = me.data?.user?.role === "admin";

  React.useEffect(() => {
    if (!accountOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAccountOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [accountOpen]);

  const logout = async () => {
    try {
      await clearSession();
      router.push("/auth/login");
    } catch {
      toast("You are still signed in. Try again in a moment.", "error");
    }
  };

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    const q = text.trim();
    router.push(q ? `/discover/roles?q=${encodeURIComponent(q)}` : "/discover/roles");
  };

  const tab = (item: (typeof PRIMARY)[number]) => {
    const active = isActive(pathname, item.href);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn("flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[10.5px] font-semibold leading-none transition-colors", active ? "text-foreground" : "text-muted-foreground")}
      >
        <span className={cn("grid h-7 w-12 place-items-center rounded-full transition-colors duration-[var(--dur-2)]", active && "bg-primary/15 text-primary")}>
          <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.2 : 1.9} />
        </span>
        <span className="max-w-full truncate">{item.label}</span>
      </Link>
    );
  };

  const link = (item: (typeof PRIMARY)[number]) => {
    const active = isActive(pathname, item.href);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex h-[72px] shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold leading-none transition-colors duration-[var(--dur-2)]",
          active ? "text-foreground" : "text-[#6C7885] hover:text-foreground"
        )}
      >
        <Icon className={cn("hidden h-[15px] w-[15px] shrink-0 lg:block", active ? "text-[#4A5560]" : "text-[#8C98A4]")} strokeWidth={1.9} />
        {item.label}
        <span
          aria-hidden
          className={cn(
            "absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-primary transition-transform duration-[var(--dur-3)] ease-[var(--ease-out)]",
            active ? "scale-x-100" : "scale-x-0"
          )}
        />
      </Link>
    );
  };

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-border bg-white pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 md:h-[72px] w-full max-w-[1080px] items-center gap-3 px-4 sm:px-6">
          <Link href="/discover" className="flex shrink-0 items-center gap-2" aria-label="JAMS home">
            <Image src="/jams-logo.png" alt="" width={403} height={322} className="h-8 w-auto shrink-0" priority />
            <span className="text-[17px] font-extrabold leading-none tracking-[-0.035em]">JAMS</span>
          </Link>

          <nav aria-label="Primary" className="ml-3 hidden shrink-0 items-stretch gap-4 md:flex lg:gap-6">
            {PRIMARY.map((item) => link(item))}
          </nav>

          <form onSubmit={search} className="ml-auto hidden min-w-0 max-w-[286px] flex-1 items-center lg:flex" role="search">
            <div className="relative w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-[15px] w-[15px] -translate-y-1/2 text-[#9AA5B1]" strokeWidth={2} />
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Search jobs, skills, trades"
                aria-label="Search jobs, skills and trades"
                className="h-9 w-full rounded-full border border-[#E4E8ED] bg-white pl-9 pr-3 text-[12px] text-foreground outline-none transition-colors placeholder:text-[#8C98A4] focus:border-[#FFC79B] focus:ring-2 focus:ring-primary/15"
              />
            </div>
          </form>

          <div className="ml-auto flex items-center gap-1 md:ml-3">
            <Link href="/discover/roles" aria-label="Search" className="press grid h-10 w-10 place-items-center rounded-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:hidden">
              <Search className="h-[18px] w-[18px]" strokeWidth={2} />
            </Link>
            <Link
              href="/capture"
              className="press inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-primary px-4 text-[12.5px] font-bold text-white shadow-[0_6px_16px_-10px_rgba(255,122,24,0.8)] transition hover:brightness-[0.97]"
            >
              <Plus className="h-4 w-4" strokeWidth={2.6} />
              Post
            </Link>

            <Link
              href="/analytics"
              aria-label="Tracker analytics"
              title="Tracker analytics"
              className={cn(
                "press hidden h-9 w-9 place-items-center rounded-[10px] transition-colors sm:grid",
                isActive(pathname, "/analytics") ? "bg-muted text-foreground" : "text-[#5C6975] hover:bg-muted hover:text-foreground"
              )}
            >
              <BarChart3 className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </Link>

            <Link
              href="/inbox-sync"
              aria-label="Inbox and notifications"
              title="Inbox and notifications"
              className="press hidden h-9 w-9 place-items-center rounded-[10px] text-[#5C6975] transition-colors hover:bg-muted hover:text-foreground sm:grid"
            >
              <Bell className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </Link>

            <div className="relative ml-0.5">
              <button
                type="button"
                onClick={() => setAccountOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={accountOpen}
                aria-label="Account menu"
                title={fullName || "Account"}
                className="press flex h-9 items-center gap-1 rounded-full pl-0.5 pr-1 transition-colors hover:bg-muted"
              >
                <span className="grid h-8 w-8 place-items-center rounded-full bg-[#FFE8D6] text-[10.5px] font-bold text-[#C25E12]">{initials}</span>
                {pathname !== "/hirers" && <ChevronDown className="h-3.5 w-3.5 text-[#7C8894]" />}
              </button>

              {accountOpen && (
                <>
                  <button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-40 cursor-default" onClick={() => setAccountOpen(false)} />
                  <div role="menu" aria-label="Account" className="sheet-in absolute right-0 top-11 z-50 w-60 rounded-2xl border border-border bg-white p-1.5 shadow-[0_24px_60px_-24px_rgb(16_24_40/0.35)]">
                    <div className="px-2.5 py-2">
                      <p className="truncate text-[13px] font-semibold">{fullName || "Your account"}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{email}</p>
                    </div>
                    <div className="my-1 h-px bg-border" />
                    <Link href="/profile" role="menuitem" onClick={() => setAccountOpen(false)} className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                      <User className="h-4 w-4" /> View profile
                    </Link>
                    <Link href="/settings" role="menuitem" onClick={() => setAccountOpen(false)} className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                      <Settings className="h-4 w-4" /> Account and preferences
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        setInstallOpen(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <Download className="h-4 w-4" /> Download app
                    </button>
                    {isReviewer && (
                      <Link href="/higher-as/review" role="menuitem" onClick={() => setAccountOpen(false)} className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                        <BarChart3 className="h-4 w-4" /> Verification queue
                      </Link>
                    )}
                    <div className="my-1 flex items-center justify-between rounded-xl px-2.5 py-1.5 text-[13px] font-medium text-muted-foreground">
                      Appearance
                      <ThemeToggle className="rounded-lg" />
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        setConfirmOut(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      <LogOut className="h-4 w-4" /> Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* phones: outside the header, so its height never depends on this */}
      <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-white px-1 pb-[env(safe-area-inset-bottom)] md:hidden">
        {PRIMARY.map((item) => tab(item))}
      </nav>

      <ConfirmDialog
        open={confirmOut}
        title="Sign out of JAMS?"
        description="Your tracker, resumes and Higher As profile stay saved. You will just need to sign in again."
        confirmLabel="Sign out"
        onCancel={() => setConfirmOut(false)}
        onConfirm={() => {
          setConfirmOut(false);
          void logout();
        }}
      />
      <PwaInstallDialog open={installOpen} onClose={() => setInstallOpen(false)} />
    </>
  );
}
