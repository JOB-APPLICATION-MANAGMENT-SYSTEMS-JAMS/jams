"use client";

/**
 * The Discover rails: profile strength and pipeline counts on the left, upcoming
 * events on the right, at the reference's widths (232px and 264px). Every number
 * is the person's own; a card with nothing to show says so.
 */
import * as React from "react";
import Link from "next/link";
import { Bookmark, CalendarDays, Check, Clock, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";

/** Rail event, flattened so the sidebar does not depend on the events API. */
export type RailEvent = {
  id: string;
  label: string;
  title: string;
  date: string;
  city: string;
  status: string;
  tone: "green" | "orange";
};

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
  headline,
  city,
  strength,
  suggestion,
}: {
  name: string;
  headline?: string;
  city?: string;
  /** null until it is known: a number that is still loading is not zero */
  strength: number | null;
  suggestion?: string;
}) {
  return (
    <Card>
      <Link href="/profile" className="group flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#FFE9D8] text-[13px] font-bold text-[#C25E12]">{initials(name)}</span>
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-bold leading-tight group-hover:text-primary">{name}</span>
          <span className="mt-0.5 block truncate text-[11.5px] text-muted-foreground">{[headline, city].filter(Boolean).join(" · ") || "Add a headline and location"}</span>
        </span>
      </Link>

      {strength !== null && (
        <>
          <div className="mt-4 flex items-baseline justify-between text-[12px] font-bold">
            <p>Profile strength</p>
            <p>{strength}%</p>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#EDF0F3]">
            <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${strength}%` }} />
          </div>
          {suggestion && (
            <p className="mt-2 text-[11.5px] leading-[1.5] text-muted-foreground">
              Next: <span className="font-semibold text-foreground">{suggestion}</span>
            </p>
          )}
        </>
      )}
      <OutlineButton href="/studio">Open portfolio</OutlineButton>
    </Card>
  );
}

export function PipelineCard({ drafts, sent, due }: { drafts?: number; sent?: number; due?: number }) {
  const rows = [
    { href: "/tracker?status=saved", label: "Saved jobs", value: drafts, Icon: Bookmark },
    { href: "/tracker", label: "Applications sent", value: sent, Icon: Check },
    { href: "/tracker", label: "Follow-ups due", value: due, Icon: Clock },
  ];
  return (
    <Card className="mt-4 divide-y divide-border py-1.5">
      {rows.map(({ href, label, value, Icon }) => (
        <Link key={label} href={href} className="flex items-center gap-2.5 py-2.5 text-[12.5px] font-semibold text-foreground hover:text-primary">
          <Icon className="h-4 w-4 text-[#7C8894]" strokeWidth={1.8} />
          {label}
          {value !== undefined && <span className="tnum ml-auto text-muted-foreground">{value}</span>}
        </Link>
      ))}
    </Card>
  );
}

export function UpcomingEventsCard({ events }: { events: RailEvent[] }) {
  return (
    <Card>
      <div className="flex items-center justify-between">
        <p className="text-[13.5px] font-bold leading-tight">Upcoming events</p>
        <Link href="/events" className="text-[11.5px] font-bold text-primary hover:underline">
          See all
        </Link>
      </div>

      <div className="mt-2 divide-y divide-border">
        {events.slice(0, 3).map((event) => (
          <Link key={event.id} href="/events" className="block py-3 first:pt-2 last:pb-1">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full border border-border px-2.5 py-[3px] text-[10.5px] font-semibold text-[#5C6975]">{event.label}</span>
              <span
                className={cn(
                  "rounded-full px-2 py-[3px] text-[10.5px] font-semibold",
                  event.tone === "green" ? "bg-[#EAF8F0] text-[#237A4A]" : "bg-[#FFF1E6] text-[#C25E12]"
                )}
              >
                {event.status}
              </span>
            </div>
            <p className="mt-1.5 text-[12.5px] font-semibold leading-tight">{event.title}</p>
            <p className="mt-1 flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
              <CalendarDays className="h-3 w-3 shrink-0" strokeWidth={1.8} /> {event.date}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
              <MapPin className="h-3 w-3 shrink-0" strokeWidth={1.8} /> {event.city}
            </p>
          </Link>
        ))}
        {!events.length && <p className="py-3 text-[12px] text-muted-foreground">Nothing coming up right now.</p>}
      </div>
    </Card>
  );
}
