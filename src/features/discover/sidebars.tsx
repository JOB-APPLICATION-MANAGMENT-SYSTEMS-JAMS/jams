"use client";

/**
 * The Discover rails: profile strength, matched roles, saved work on the left;
 * upcoming events and the sponsored slot on the right - all drawn to the widths
 * measured off the reference (232px and 264px).
 */
import * as React from "react";
import Link from "next/link";
import { Bookmark, Briefcase, CalendarDays, Check, ChevronRight, MapPin, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { MATCHED_ROLES, type RailEvent } from "./feed-data";

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn("rounded-2xl border border-border bg-card p-4 shadow-[0_1px_2px_rgb(16_24_40/0.04)]", className)}>{children}</section>;
}

function OutlineButton({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="mt-3 flex h-9 w-full items-center justify-center rounded-[10px] border-[1.5px] border-[#2F3943] text-[11.5px] font-bold text-[#2F3943] transition-colors hover:bg-[#2F3943] hover:text-white dark:border-ink dark:text-ink dark:hover:bg-ink dark:hover:text-background"
    >
      {children}
    </Link>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function ProfileCard({
  name,
  trade,
  city,
  matches,
  saved,
  rating,
  strength,
}: {
  name: string;
  trade: string;
  city: string;
  matches: number;
  saved: number;
  rating: number;
  strength: number;
}) {
  return (
    <Card>
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#FFE9D8] text-[13px] font-bold text-[#C25E12]">{initials(name)}</span>
        <div className="min-w-0">
          <p className="truncate text-[14px] font-bold leading-tight">{name}</p>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {trade} · {city}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1 rounded-full border border-[#BFE7D0] bg-[#F0FAF4] px-2.5 py-1 text-[10px] font-semibold text-[#237A4A]">
          <ShieldCheck className="h-3 w-3" strokeWidth={2} /> Verified
        </span>
        <span className="rounded-full border border-border px-2.5 py-1 text-[10px] font-semibold text-[#4A5560]">{trade}</span>
      </div>

      <div className="mt-3 grid grid-cols-3 divide-x divide-border rounded-[10px] border border-border py-2 text-center">
        <div>
          <p className="text-[17px] font-extrabold leading-none">{matches}</p>
          <p className="mt-1 text-[10px] text-muted-foreground">Matches</p>
        </div>
        <div>
          <p className="text-[17px] font-extrabold leading-none">{saved}</p>
          <p className="mt-1 text-[10px] text-muted-foreground">Saved</p>
        </div>
        <div>
          <p className="flex items-center justify-center gap-1 text-[17px] font-extrabold leading-none">
            <span className="text-[#F5B416]">★</span>
            {rating}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Rating</p>
        </div>
      </div>

      <div className="mt-4 flex items-baseline justify-between">
        <p className="text-[12px] font-bold">Resume Strength</p>
        <p className="text-[12px] font-bold">{strength}%</p>
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#EDF0F3]">
        <div className="h-full rounded-full bg-primary" style={{ width: `${strength}%` }} />
      </div>
      <p className="mt-1.5 text-[10px] leading-[1.55] text-muted-foreground">Add one more verified certificate to unlock national matches.</p>

      <OutlineButton href="/studio">Open Resume Studio</OutlineButton>
    </Card>
  );
}

export function MatchedCard() {
  return (
    <Card className="mt-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[13.5px] font-bold leading-tight">Matched for you</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">Roles that fit your resume.</p>
        </div>
        <span className="shrink-0 rounded-full bg-[#FFF1E6] px-2.5 py-1 text-[10px] font-semibold text-[#C25E12]">3 new</span>
      </div>

      <div className="mt-2 divide-y divide-border">
        {MATCHED_ROLES.map((role) => (
          <Link key={role.title} href="/discover/roles" className="group flex items-center gap-2.5 py-2.5 first:pt-1.5">
            <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[9px] bg-[#FFF4EA] text-[#B4601B]">
              <Briefcase className="h-[15px] w-[15px]" strokeWidth={1.7} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[11.5px] font-semibold leading-tight text-foreground group-hover:text-primary">{role.title}</span>
              <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">{role.meta}</span>
            </span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#B3BCC5] transition-transform group-hover:translate-x-0.5" />
          </Link>
        ))}
      </div>

      <Link href="/discover/roles" className="mt-1 inline-flex text-[10.5px] font-bold text-primary hover:underline">
        See all matches
      </Link>
    </Card>
  );
}

export function SavedCard() {
  return (
    <Card className="mt-4 py-2">
      <Link href="/tracker" className="flex items-center gap-2.5 py-2 text-[12.5px] font-semibold text-foreground hover:text-primary">
        <Bookmark className="h-4 w-4 text-[#7C8894]" strokeWidth={1.8} />
        Saved Jobs
        <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full border border-border px-1 text-[9.5px] font-semibold text-[#5C6975]">5</span>
      </Link>
      <div className="h-px bg-border" />
      <Link href="/tracker" className="flex items-center gap-2.5 py-2 text-[12.5px] font-semibold text-foreground hover:text-primary">
        <Check className="h-4 w-4 text-[#7C8894]" strokeWidth={2} />
        My applications
        <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full border border-border px-1 text-[9.5px] font-semibold text-[#5C6975]">3</span>
      </Link>
    </Card>
  );
}

export function UpcomingEventsCard({ events, onSeeAll }: { events: RailEvent[]; onSeeAll?: () => void }) {
  return (
    <Card>
      <div className="flex items-center justify-between">
        <p className="text-[13.5px] font-bold leading-tight">Upcoming Events</p>
        <Link href="/events" onClick={onSeeAll} className="text-[10.5px] font-bold text-primary hover:underline">
          See all
        </Link>
      </div>

      <div className="mt-2 divide-y divide-border">
        {events.slice(0, 3).map((event) => (
          <Link key={event.id} href="/events" className="block py-3 first:pt-2 last:pb-1">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full border border-border px-2.5 py-[3px] text-[9.5px] font-semibold text-[#5C6975]">{event.label}</span>
              <span
                className={cn(
                  "rounded-full px-2 py-[3px] text-[9.5px] font-semibold",
                  event.tone === "green" ? "bg-[#EAF8F0] text-[#237A4A]" : "bg-[#FFF1E6] text-[#C25E12]"
                )}
              >
                {event.status}
              </span>
            </div>
            <p className="mt-1.5 text-[11.5px] font-semibold leading-tight">{event.title}</p>
            <p className="mt-1 flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <CalendarDays className="h-3 w-3 shrink-0" strokeWidth={1.8} /> {event.date}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <MapPin className="h-3 w-3 shrink-0" strokeWidth={1.8} /> {event.city}
            </p>
          </Link>
        ))}
      </div>

      <OutlineButton href="/events">View All Events</OutlineButton>
    </Card>
  );
}

export function SponsoredCard() {
  return (
    <Card className="mt-4">
      <p className="text-[9px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">Sponsored</p>
      <p className="mt-2 text-[13px] font-bold leading-snug">Promote your company or program</p>
      <p className="mt-1 text-[10.5px] leading-[1.55] text-muted-foreground">Reach verified tradespeople across Nigeria.</p>
      <OutlineButton href="/events">Learn More</OutlineButton>
    </Card>
  );
}
