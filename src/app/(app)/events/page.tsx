"use client";

/**
 * Events - hiring fairs, trainings, seminars and programmes.
 *
 * The reference layout: title and location-aware subtitle on the left, search and
 * a city select on the right; a chip row for the kind of event; Upcoming /
 * Registered / Saved / Past as underlined tabs; one featured event split across
 * an image and a content pane; then a two-column grid. The right rail carries
 * "Your events" and the company call to action.
 *
 * The list is live from `/events` (demo rows included by the backend). Register
 * and save are local until the platform has a registration table; the calendar
 * download is real and writes a standard `.ics`.
 */
import * as React from "react";
import {
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  ImageIcon,
  MapPin,
  Search,
  Users,
  Video,
  X,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { appFetch } from "@/lib/api";
import { qk } from "@/lib/queries";
import type { EventKind, EventListing, EventsResponse } from "@/types";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/display";

const KIND_LABEL: Record<EventKind, string> = {
  hiring: "Job fair",
  training: "Training",
  seminar: "Seminar",
  story: "Story",
  meetup: "Meetup",
  ad: "Program",
};

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function when(iso: string) {
  const d = new Date(iso);
  return {
    weekday: DAY[d.getDay()],
    day: d.getDate(),
    month: MONTH[d.getMonth()],
    time: d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }),
    full: d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }),
  };
}

function dateLine(event: EventListing) {
  const start = when(event.starts_at);
  const end = event.ends_at ? when(event.ends_at) : null;
  return `${start.weekday} ${start.day} ${start.month} · ${start.time}${end ? ` to ${end.time}` : ""}`;
}

/** A real calendar invitation. No server, no account, works in Google/Apple/Outlook. */
function downloadIcs(e: EventListing) {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const end = e.ends_at ?? new Date(new Date(e.starts_at).getTime() + 2 * 3_600_000).toISOString();
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//JAMS//Events//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${e.id}@jams`,
    `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(e.starts_at)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${e.title.replace(/[,;]/g, " ")}`,
    `DESCRIPTION:${e.description.replace(/[,;]/g, " ").slice(0, 500)}`,
    `LOCATION:${[e.venue, e.city, e.country].filter(Boolean).join(", ").replace(/[,;]/g, " ")}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${e.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.ics`;
  document.body.appendChild(a);
  a.click();
  // Remove and revoke on the next tick, not synchronously: Chromium starts the
  // download after the click returns, and an anchor that is already detached can
  // have its blob URL revoked before the browser reads it.
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}

function EventArt({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("event-art relative grid place-items-center overflow-hidden", className)}
    >
      <ImageIcon className="h-6 w-6 text-[#9FAAB5]" strokeWidth={1.4} />
    </div>
  );
}

function StatusPill({ price, kind }: { price: string; kind: EventKind }) {
  const free = /free/i.test(price);
  const applications = kind === "ad";
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-[4px] text-[9px] font-semibold",
        applications
          ? "bg-[#FDF3D8] text-[#A87A12]"
          : free
            ? "bg-[#EAF8F0] text-[#237A4A]"
            : "border border-border bg-white text-[#4A5560] dark:bg-card"
      )}
    >
      {applications ? "Applications open" : price || "Free"}
    </span>
  );
}

type ChipKey = "all" | "training" | "programs" | "jobfairs" | "online";

const CHIPS: { key: ChipKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "training", label: "Training" },
  { key: "programs", label: "Programs" },
  { key: "jobfairs", label: "Job fairs" },
  { key: "online", label: "Online" },
];

type Tab = "upcoming" | "registered" | "saved" | "past";

export default function EventsPage() {
  const [text, setText] = React.useState("");
  const [q, setQ] = React.useState("");
  const [chip, setChip] = React.useState<ChipKey>("all");
  const [cityChoice, setCityChoice] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<Tab>("upcoming");
  const [saved, setSaved] = React.useState<string[]>([]);
  // `null` follows the demo default (the first two listings); once the person
  // registers or unregisters, the explicit list takes over. Derived, never seeded
  // from an effect - a synchronous setState there triggers a cascading render.
  const [registeredChoice, setRegisteredChoice] = React.useState<string[] | null>(null);
  const [openId, setOpenId] = React.useState<string | null>(null);

  React.useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  const params = {
    q: q || undefined,
    kind: chip === "training" ? "training" : chip === "programs" ? "ad" : chip === "jobfairs" ? "hiring" : undefined,
    city: cityChoice || undefined,
    format: chip === "online" ? "virtual" : undefined,
  };

  const events = useQuery<EventsResponse>({
    queryKey: qk.eventList(params),
    queryFn: () => appFetch("/events", { params, _auth: true }),
    staleTime: 60_000,
  });

  const items = React.useMemo(() => events.data?.items ?? [], [events.data]);
  const registered = React.useMemo(
    () => registeredChoice ?? items.slice(0, 2).map((event) => event.id),
    [registeredChoice, items]
  );
  const near = events.data?.viewer.city?.trim() || "Port Harcourt";
  const cities = React.useMemo(() => {
    const counts = Object.entries(events.data?.facets.city ?? {}).sort((a, b) => b[1] - a[1]).map(([city]) => city);
    return counts.includes(near) ? counts : [near, ...counts];
  }, [events.data, near]);

  // The reference always opens with a hero. Fall back to the first listing when
  // the API has no featured flag, so the layout never collapses into a bare grid.
  const featured = tab === "upcoming" ? (items.find((event) => event.featured) ?? items[0] ?? null) : null;
  const base = featured ? items.filter((event) => event.id !== featured.id) : items;
  const shown =
    tab === "registered"
      ? base.filter((event) => registered.includes(event.id))
      : tab === "saved"
        ? base.filter((event) => saved.includes(event.id))
        : tab === "past"
          ? []
          : base;

  const registeredEvents = items.filter((event) => registered.includes(event.id));

  const toggleSaved = (id: string) => setSaved((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  const register = (event: EventListing) => {
    if (!registered.includes(event.id)) setRegisteredChoice([...registered, event.id]);
    toast(`Registered for “${event.title}”`, "success");
  };

  const isRegistered = (id: string) => registered.includes(id);

  return (
    <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-5 lg:flex-row lg:items-start">
      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[28px]">Events</h1>
            <p className="mt-1 text-[12px] text-muted-foreground sm:text-[12.5px]">Training, programs and job fairs near {near}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                setQ(text.trim());
              }}
              className="relative w-full sm:w-auto"
            >
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Search events"
                aria-label="Search events"
                className="h-9 w-full rounded-[10px] border border-[#E4E8ED] bg-white pl-3 pr-10 text-[11.5px] outline-none placeholder:text-[#8C98A4] focus:border-[#FFC79B] focus:ring-2 focus:ring-primary/15 sm:w-[220px] dark:bg-card"
              />
              <button
                type="submit"
                aria-label="Search events"
                title="Search events"
                className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-lg text-[#7C8894] transition-colors hover:bg-muted hover:text-foreground"
              >
                <Search className="h-[14px] w-[14px]" strokeWidth={2} />
              </button>
            </form>

            <label className="relative inline-flex shrink-0 items-center">
              <span className="sr-only">City</span>
              <MapPin className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#7C8894]" strokeWidth={1.9} />
              <select
                value={cityChoice ?? near}
                onChange={(e) => setCityChoice(e.target.value)}
                className="h-9 w-[142px] cursor-pointer appearance-none rounded-[10px] border border-[#E4E8ED] bg-white pl-8 pr-7 text-[11.5px] font-semibold text-foreground outline-none focus:border-[#FFC79B] dark:bg-card"
              >
                <option value="">All cities</option>
                {cities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-[#7C8894]" />
            </label>
          </div>
        </header>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {CHIPS.map((item) => (
            <Chip key={item.key} active={chip === item.key} onClick={() => setChip(item.key)}>
              {item.label}
            </Chip>
          ))}
        </div>

        <div className="mt-4 flex items-center gap-6 border-b border-border">
          {(
            [
              { key: "upcoming", label: "Upcoming" },
              { key: "registered", label: "Registered", count: registered.length },
              { key: "saved", label: "Saved", count: saved.length },
              { key: "past", label: "Past" },
            ] as { key: Tab; label: string; count?: number }[]
          ).map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex items-center gap-1.5 pb-2.5 text-[12.5px] font-semibold transition-colors",
                  active ? "text-foreground" : "text-[#6C7885] hover:text-foreground"
                )}
              >
                {item.label}
                {item.count ? (
                  <span className={cn("grid h-[17px] min-w-[17px] place-items-center rounded-full px-1 text-[9px] font-semibold", active ? "bg-[#EDF0F3] text-foreground" : "bg-muted text-muted-foreground")}>
                    {item.count}
                  </span>
                ) : null}
                {active && <span aria-hidden className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-primary" />}
              </button>
            );
          })}
        </div>

        {events.isPending ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-[260px] animate-pulse rounded-2xl border border-border bg-card" />
            ))}
          </div>
        ) : events.error ? (
          <div className="mt-4 rounded-2xl border border-border bg-card px-6 py-10 text-center">
            <p className="text-[14px] font-semibold">Couldn’t load events</p>
            <p className="mt-1 text-[12px] text-muted-foreground">{events.error instanceof Error ? events.error.message : "Try again in a moment."}</p>
            <Button variant="outline" size="sm" className="mt-4" onClick={() => events.refetch()}>
              Try again
            </Button>
          </div>
        ) : shown.length === 0 && !featured ? (
          <div className="mt-4 grid place-items-center rounded-2xl border border-border bg-card px-6 py-16 text-center">
            <CalendarDays className="h-7 w-7 text-[#A3AFBB]" strokeWidth={1.5} />
            <p className="mt-2 text-[14px] font-semibold">{tab === "past" ? "No past events" : tab === "saved" ? "No saved events yet" : "Nothing matches those filters"}</p>
            <p className="mt-1 max-w-sm text-[12px] text-muted-foreground">
              {tab === "past"
                ? "Events you attended will be kept here."
                : tab === "saved"
                  ? "Bookmark an event and it will wait for you here."
                  : "Try a different search, city or category."}
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {featured && (
              <FeaturedEvent
                event={featured}
                onOpen={() => setOpenId(featured.id)}
                saved={saved.includes(featured.id)}
                onSave={() => toggleSaved(featured.id)}
                onRegister={() => register(featured)}
              />
            )}

            {shown.length > 0 && (
              <div className="grid gap-4 sm:grid-cols-2">
                {shown.map((event) => (
                  <EventCard
                    key={event.id}
                    event={event}
                    onOpen={() => setOpenId(event.id)}
                    saved={saved.includes(event.id)}
                    onSave={() => toggleSaved(event.id)}
                    onRegister={() => register(event)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <aside className="w-full shrink-0 space-y-4 lg:w-[264px]">
        <section className="rounded-2xl border border-border bg-card p-4 shadow-[0_1px_2px_rgb(16_24_40/0.04)]">
          <div className="flex items-center justify-between">
            <p className="text-[13.5px] font-bold">Your events</p>
            <button type="button" onClick={() => setTab("registered")} className="text-[10.5px] font-bold text-primary hover:underline">
              See all
            </button>
          </div>

          {registeredEvents.length === 0 ? (
            <p className="mt-3 rounded-[10px] bg-muted/60 px-3 py-4 text-[11px] leading-relaxed text-muted-foreground">
              Nothing registered yet. Tap Register on an event and it will appear here.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {registeredEvents.slice(0, 3).map((event, index) => (
                <div key={event.id}>
                  <button type="button" onClick={() => setOpenId(event.id)} className="group block w-full text-left">
                    <span className="inline-flex rounded-full bg-[#EAF8F0] px-2 py-[3px] text-[8.5px] font-semibold text-[#237A4A]">You’re registered</span>
                    <span className="mt-1.5 block text-[11.5px] font-semibold leading-tight group-hover:text-primary">{event.title}</span>
                    <span className="mt-1 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                      <CalendarDays className="h-3 w-3" strokeWidth={1.8} /> {when(event.starts_at).weekday} {when(event.starts_at).day} {when(event.starts_at).month} · {event.city}
                    </span>
                  </button>
                  {index < Math.min(registeredEvents.length, 3) - 1 && <div className="mt-3 h-px bg-border" />}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-border bg-card p-4 shadow-[0_1px_2px_rgb(16_24_40/0.04)]">
          <p className="text-[9px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">For companies</p>
          <p className="mt-2 text-[13px] font-bold leading-snug">Run a training or program?</p>
          <p className="mt-1 text-[10.5px] leading-[1.55] text-muted-foreground">List it on JAMS and reach verified tradespeople across Nigeria.</p>
          <a
            href="mailto:events@jams.ng?subject=Host%20an%20event%20on%20JAMS"
            className="mt-3 flex h-9 w-full items-center justify-center rounded-[10px] border-[1.5px] border-[#2F3943] text-[11px] font-bold text-[#2F3943] transition-colors hover:bg-[#2F3943] hover:text-white dark:border-ink dark:text-ink dark:hover:bg-ink dark:hover:text-background"
          >
            Create an event
          </a>
        </section>
      </aside>

      <EventDialog event={items.find((event) => event.id === openId) ?? null} onClose={() => setOpenId(null)} onRegister={register} registered={openId ? isRegistered(openId) : false} />
    </div>
  );
}

function FeaturedEvent({
  event,
  onOpen,
  saved,
  onSave,
  onRegister,
}: {
  event: EventListing;
  onOpen: () => void;
  saved: boolean;
  onSave: () => void;
  onRegister: () => void;
}) {
  const free = /free/i.test(event.price) || !event.price;
  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgb(16_24_40/0.04)] sm:grid sm:grid-cols-[0.92fr_1.08fr]">
      <button type="button" onClick={onOpen} className="block w-full text-left" aria-label={`Open ${event.title}`}>
        <EventArt className="h-[168px] w-full sm:h-full sm:min-h-[224px]" />
      </button>
      <div className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-[#FFF1E6] px-2.5 py-[4px] text-[9px] font-semibold text-[#C25E12]">Featured</span>
          <span className="rounded-full border border-border px-2.5 py-[4px] text-[9px] font-semibold text-[#4A5560]">{KIND_LABEL[event.kind]}</span>
          <span className={cn("rounded-full px-2.5 py-[4px] text-[9px] font-semibold", free ? "bg-[#EAF8F0] text-[#237A4A]" : "border border-border text-[#4A5560]")}>
            {event.price || "Free"}
          </span>
        </div>

        <p className="mt-3 flex items-center gap-1.5 text-[10.5px] font-semibold text-[#C25E12]">
          <CalendarDays className="h-3.5 w-3.5" strokeWidth={1.9} />
          {dateLine(event)}
        </p>

        <button type="button" onClick={onOpen} className="mt-1 block text-left">
          <h2 className="text-[19px] font-extrabold leading-tight tracking-[-0.025em] hover:text-primary sm:text-[21px]">{event.title}</h2>
        </button>
        <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-[1.55] text-muted-foreground">{event.description}</p>
        <p className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground">
          <MapPin className="h-3 w-3" strokeWidth={1.8} /> {event.city}
          {event.seats ? ` · ${event.seats} spots left` : event.format === "virtual" ? " · joins from anywhere" : ""}
        </p>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={onRegister}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary text-[11.5px] font-semibold text-white transition hover:brightness-[0.97]"
          >
            {free ? "Register for free" : "Register"}
          </button>
          <button
            type="button"
            onClick={onSave}
            aria-pressed={saved}
            aria-label={saved ? "Remove from saved events" : "Save event"}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-border bg-white text-[#5C6975] transition-colors hover:bg-muted dark:bg-card"
          >
            <Bookmark className={cn("h-4 w-4", saved && "fill-[#F5B416] text-[#F5B416]")} strokeWidth={1.8} />
          </button>
        </div>
      </div>
    </article>
  );
}

function EventCard({
  event,
  onOpen,
  saved,
  onSave,
  onRegister,
}: {
  event: EventListing;
  onOpen: () => void;
  saved: boolean;
  onSave: () => void;
  onRegister: () => void;
}) {
  const info = when(event.starts_at);
  const applications = event.kind === "ad";
  const meta = event.seats ? `${event.seats} spots left` : event.format === "virtual" ? "Joins from anywhere" : event.host;

  return (
    <article className="animate-stagger flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgb(16_24_40/0.04)]">
      <div className="relative">
        <button type="button" onClick={onOpen} className="block w-full" aria-label={`Open ${event.title}`}>
          <EventArt className="h-[138px] w-full" />
        </button>
        <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-[4px] text-[9px] font-semibold text-[#4A5560] shadow-sm">{KIND_LABEL[event.kind]}</span>
        <button
          type="button"
          onClick={onSave}
          aria-pressed={saved}
          aria-label={saved ? "Remove from saved events" : "Save event"}
          className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-full bg-white/95 text-[#5C6975] shadow-sm transition-colors hover:bg-white"
        >
          <Bookmark className={cn("h-3.5 w-3.5", saved && "fill-[#F5B416] text-[#F5B416]")} strokeWidth={1.8} />
        </button>
      </div>

      <div className="px-3.5 pt-3">
        <p className="flex items-center gap-1 text-[9.5px] font-semibold text-[#C25E12]">
          <CalendarDays className="h-3 w-3" strokeWidth={2} /> {info.weekday} {info.day} {info.month}
        </p>
        <button type="button" onClick={onOpen} className="mt-1 block w-full text-left">
          <h3 className="text-[13px] font-bold leading-snug tracking-[-0.01em] hover:text-primary">{event.title}</h3>
        </button>
        <p className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
          <MapPin className="h-3 w-3" strokeWidth={1.8} /> {event.city}
        </p>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border px-3.5 py-3">
        <div className="min-w-0">
          <StatusPill price={event.price} kind={event.kind} />
          <p className="mt-1 truncate text-[9px] italic text-muted-foreground">{meta}</p>
        </div>
        <button
          type="button"
          onClick={applications ? onOpen : onRegister}
          className={cn(
            "inline-flex h-[30px] shrink-0 items-center gap-1 rounded-full px-3.5 text-[10.5px] font-semibold transition",
            applications ? "border border-[#DCE2E8] bg-white text-foreground hover:bg-muted dark:bg-card" : "bg-primary text-white hover:brightness-[0.97]"
          )}
        >
          {applications ? "Apply" : "Register"}
        </button>
      </div>
    </article>
  );
}

function EventDialog({
  event,
  onClose,
  onRegister,
  registered,
}: {
  event: EventListing | null;
  onClose: () => void;
  onRegister: (event: EventListing) => void;
  registered: boolean;
}) {
  return (
    <Modal open={!!event} onClose={onClose} label="Event details" className="max-w-lg">
      {event && (
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#FFF1E6] text-center">
              <span className="text-[8px] font-bold uppercase tracking-wider text-[#C25E12]">{when(event.starts_at).month}</span>
              <span className="text-[15px] font-extrabold leading-none">{when(event.starts_at).day}</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-[#FFF1E6] px-2.5 py-[3px] text-[9px] font-semibold text-[#C25E12]">{KIND_LABEL[event.kind]}</span>
                {event.featured && <span className="rounded-full bg-[#EAF8F0] px-2.5 py-[3px] text-[9px] font-semibold text-[#237A4A]">Featured</span>}
              </div>
              <h2 className="mt-1 text-[17px] font-bold leading-tight">{event.title}</h2>
              <p className="text-[11px] text-muted-foreground">{event.host}</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="text-[12.5px] leading-relaxed text-muted-foreground">{event.description}</p>

          <dl className="grid gap-2 rounded-xl border border-border p-3 text-[11px] sm:grid-cols-2">
            <div>
              <dt className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">When</dt>
              <dd className="mt-0.5 font-medium">
                {when(event.starts_at).full} · {when(event.starts_at).time}
              </dd>
            </div>
            <div>
              <dt className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">Where</dt>
              <dd className="mt-0.5 font-medium">
                {event.venue}, {event.city}
              </dd>
            </div>
            <div>
              <dt className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">Format</dt>
              <dd className="mt-0.5 flex items-center gap-1 font-medium capitalize">
                {event.format === "virtual" ? <Video className="h-3 w-3" /> : <Users className="h-3 w-3" />} {event.format}
              </dd>
            </div>
            <div>
              <dt className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">Price</dt>
              <dd className="mt-0.5 font-medium">{event.price || "Free"}</dd>
            </div>
            {event.seats && (
              <div>
                <dt className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">Seats</dt>
                <dd className="mt-0.5 font-medium">{event.seats}</dd>
              </div>
            )}
          </dl>

          <div className="flex flex-wrap gap-2 border-t border-border pt-3">
            <Button variant="azure" size="sm" onClick={() => onRegister(event)} disabled={registered}>
              {registered ? <Check className="h-3.5 w-3.5" /> : <CalendarDays className="h-3.5 w-3.5" />}
              {registered ? "You’re registered" : "Register"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                downloadIcs(event);
                toast("Calendar file downloaded", "success");
              }}
            >
              <CalendarPlus className="h-3.5 w-3.5" /> Add to calendar
            </Button>
            {event.url && (
              <a
                href={event.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1 px-2 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                Event page <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
