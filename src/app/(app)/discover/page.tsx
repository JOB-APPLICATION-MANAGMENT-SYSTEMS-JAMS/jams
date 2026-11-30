"use client";

/**
 * Discover - the reference's three-column home.
 *
 * Left: who you are, how strong the resume is, matched roles and saved work.
 * Centre: the community feed (problems, open roles, finished work, testimonials)
 * under a greeting and four tabs.
 * Right: upcoming events and the sponsored slot.
 *
 * Profile identity, matched roles and events come from the API. The feed itself
 * is seeded demo content (see `features/discover/feed-data.ts`) until the network
 * tables carry posts.
 */
import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { appFetch } from "@/lib/api";
import { qk } from "@/lib/queries";
import type { EventListing, EventsResponse } from "@/types";
import { cn } from "@/lib/utils";
import { FeedCard } from "@/features/discover/feed-card";
import {
  FALLBACK_RAIL_EVENTS,
  FEED_POSTS,
  MATCHED_ROLES,
  PROFILE_FALLBACK,
  type RailEvent,
} from "@/features/discover/feed-data";
import { MatchedCard, ProfileCard, SavedCard, SponsoredCard, UpcomingEventsCard } from "@/features/discover/sidebars";

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function railDate(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${DAY[d.getDay()]} ${d.getDate()} ${MONTH[d.getMonth()]} · ${time}`;
}

function toRailEvent(event: EventListing): RailEvent {
  const label =
    event.kind === "ad" ? "Program" : event.kind === "hiring" ? "Job fair" : event.kind === "meetup" ? "Meetup" : event.kind === "seminar" ? "Seminar" : "Training";
  const free = !event.price || /free/i.test(event.price);
  return {
    id: event.id,
    label,
    title: event.title,
    date: railDate(event.starts_at),
    city: event.city,
    status: free ? "Free" : event.price,
    tone: free ? "green" : "orange",
  };
}

const TABS = [
  { key: "all", label: "All", href: null },
  { key: "problems", label: "Problems", href: "/discover/problems" },
  { key: "roles", label: "Open roles", href: "/discover/roles" },
  { key: "testimonials", label: "Testimonials", href: null },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export default function DiscoverPage() {
  const [tab, setTab] = React.useState<TabKey>("all");

  const profile = useQuery<{ identity?: { full_name?: string; name?: string; headline?: string; location?: string } }>({
    queryKey: qk.profile(),
    queryFn: () => appFetch("/profile", { _auth: true }),
    staleTime: 60_000,
  });

  const events = useQuery<EventsResponse>({
    queryKey: qk.eventList({ rail: true }),
    queryFn: () => appFetch("/events", { _auth: true }),
    staleTime: 60_000,
  });

  const identity = profile.data?.identity;
  const name = identity?.full_name?.trim() || identity?.name?.trim() || PROFILE_FALLBACK.name;
  const firstName = name.split(/\s+/)[0] || name;
  const trade = identity?.headline?.trim() || PROFILE_FALLBACK.trade;
  const city = identity?.location?.trim() || PROFILE_FALLBACK.city;

  const railEvents = React.useMemo<RailEvent[]>(() => {
    const items = events.data?.items ?? [];
    if (!items.length) return FALLBACK_RAIL_EVENTS;
    return items.slice(0, 3).map(toRailEvent);
  }, [events.data]);

  const posts = tab === "testimonials" ? FEED_POSTS.filter((post) => post.kind === "testimonial") : FEED_POSTS;
  const newMatches = MATCHED_ROLES.length;

  return (
    <div className="mx-auto grid w-full max-w-[1080px] grid-cols-1 items-start gap-5 lg:grid-cols-[208px_minmax(0,1fr)_228px] xl:grid-cols-[232px_minmax(0,1fr)_264px]">
      <aside aria-label="Your profile" className="order-2 lg:order-1">
        <ProfileCard
          name={name}
          trade={trade}
          city={city}
          matches={PROFILE_FALLBACK.matches}
          saved={PROFILE_FALLBACK.saved}
          rating={PROFILE_FALLBACK.rating}
          strength={PROFILE_FALLBACK.strength}
        />
        <MatchedCard />
        <SavedCard />
      </aside>

      <div className="order-1 min-w-0 lg:order-2">
        <header>
          <h1 className="text-[26px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[28px]">Good morning, {firstName}</h1>
          <p className="mt-1 text-[12px] text-muted-foreground sm:text-[12.5px]">
            <span className="font-semibold text-primary">{newMatches} new matches</span> and{" "}
            <span className="font-semibold text-primary">1 urgent problem</span> near you today.
          </p>
        </header>

        <nav aria-label="Feed filter" className="mt-4 flex items-center gap-6 border-b border-border sm:gap-7">
          {TABS.map((item) => {
            if (item.href) {
              return (
                <Link key={item.key} href={item.href} className="relative pb-2.5 text-[12.5px] font-semibold text-[#6C7885] transition-colors hover:text-foreground">
                  {item.label}
                </Link>
              );
            }
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative pb-2.5 text-[12.5px] font-semibold transition-colors",
                  active ? "text-foreground" : "text-[#6C7885] hover:text-foreground"
                )}
              >
                {item.label}
                {active && <span aria-hidden className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-primary" />}
              </button>
            );
          })}
        </nav>

        <div className="mt-4 space-y-4">
          {posts.map((post) => (
            <FeedCard key={post.id} post={post} />
          ))}
          {posts.length === 0 && (
            <div className="rounded-2xl border border-border bg-card px-6 py-12 text-center text-[13px] text-muted-foreground">
              No testimonials yet. Finished work posted by tradespeople will show up here.
            </div>
          )}
        </div>
      </div>

      <aside aria-label="Events and sponsors" className="order-3">
        <UpcomingEventsCard events={railEvents} />
        <SponsoredCard />
      </aside>
    </div>
  );
}
