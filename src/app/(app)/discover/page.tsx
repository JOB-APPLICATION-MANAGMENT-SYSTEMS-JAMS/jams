"use client";

/**
 * Discover, the home screen: roles ranked against this person's profile in the
 * middle, their own numbers and the next events at the sides. Nothing here is
 * sample content; an empty account gets the next useful step instead.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, Search } from "lucide-react";
import { appFetch } from "@/lib/api";
import { qk } from "@/lib/queries";
import { Button, buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/display";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { JobCard } from "@/features/jobs/job-card";
import { PipelineCard, ProfileCard, UpcomingEventsCard, type RailEvent } from "@/features/discover/sidebars";
import { useBoardRefresh } from "@/features/jobs/use-board-refresh";
import { cn } from "@/lib/utils";
import type { EventListing, EventsResponse, SearchResponse } from "@/types";

const KIND: Record<string, string> = { ad: "Program", hiring: "Job fair", meetup: "Meetup", seminar: "Seminar" };
const WHEN = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function toRailEvent(event: EventListing): RailEvent {
  const free = !event.price || /free/i.test(event.price);
  return { id: event.id, label: KIND[event.kind] ?? "Training", title: event.title, date: WHEN.format(new Date(event.starts_at)), city: event.city, status: free ? "Free" : event.price, tone: free ? "green" : "orange" };
}

/** Same request the Roles page opens with, so moving there costs nothing. */
const FIRST_PAGE = { page: "1", page_size: "12" };
const subscribe = () => () => {};
const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

export default function DiscoverPage() {
  const router = useRouter();
  // the page is prerendered, so the hour is only known once it is in the browser
  const hello = React.useSyncExternalStore(subscribe, greeting, () => "Welcome back");
  const profile = useQuery<{ identity?: { full_name?: string; name?: string; headline?: string; location?: string } }>({ queryKey: qk.profile(), queryFn: () => appFetch("/profile", { _auth: true }) });
  const strength = useQuery<{ score: number; suggestions: { label: string }[] }>({ queryKey: qk.completeness(), queryFn: () => appFetch("/profile/completeness", { _auth: true }) });
  const pipeline = useQuery<{ drafts: number; sent: number; follow_ups_due?: number }>({ queryKey: ["analytics", "pipeline"], queryFn: () => appFetch("/analytics/pipeline", { _auth: true }), staleTime: 15_000 });
  const events = useQuery<EventsResponse>({ queryKey: qk.eventList({ rail: true }), queryFn: () => appFetch("/events", { _auth: true }) });
  const jobs = useQuery<SearchResponse>({ queryKey: qk.jobList(FIRST_PAGE), queryFn: () => appFetch("/jobs/search", { params: FIRST_PAGE, _auth: true }), staleTime: 30_000 });

  const { refreshing, refresh } = useBoardRefresh(() => void jobs.refetch());

  const identity = profile.data?.identity;
  const name = identity?.full_name?.trim() || identity?.name?.trim() || "";
  const roles = (jobs.data?.items ?? []).filter((job) => !job.ignored && !job.applied).slice(0, 8);

  return (
    <div className="mx-auto grid w-full max-w-[1080px] grid-cols-1 items-start gap-5 lg:grid-cols-[208px_minmax(0,1fr)_228px] xl:grid-cols-[232px_minmax(0,1fr)_264px]">
      <aside aria-label="Your profile" className="order-2 lg:order-1">
        <ProfileCard name={name || "Your profile"} headline={identity?.headline?.trim()} city={identity?.location?.trim()} strength={strength.data ? Math.round(strength.data.score ?? 0) : null} suggestion={strength.data?.suggestions?.[0]?.label} />
        <PipelineCard drafts={pipeline.data?.drafts} sent={pipeline.data?.sent} due={pipeline.data?.follow_ups_due} />
      </aside>

      <div className="order-1 min-w-0 lg:order-2">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[26px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[28px]">
              {hello}
              {name && `, ${name.split(/\s+/)[0]}`}
            </h1>
            <p className="mt-1 text-[13px] text-muted-foreground">Roles that fit your profile, best match first.</p>
          </div>
          <Link href="/discover/roles" className={buttonClass("outline", "sm")}>
            <Search className="h-3.5 w-3.5" /> Search all roles
          </Link>
        </header>

        <div className="mt-4 space-y-4">
          {jobs.isPending ? (
            [0, 1, 2].map((i) => <Skeleton key={i} className="h-44 w-full" />)
          ) : jobs.error ? (
            <ErrorState error={jobs.error} onRetry={() => jobs.refetch()} />
          ) : roles.length ? (
            roles.map((job) => (
              <JobCard key={job.id} job={job} onOpen={() => router.push(`/jobs/${job.id}`)} onPrepare={() => router.push(`/studio?job=${job.id}`)} />
            ))
          ) : (
            <EmptyState
              title={refreshing ? "Searching the job boards" : "No roles here yet"}
              description={refreshing ? "Roles appear here as the boards answer. This takes up to half a minute." : "JAMS searches the job boards and puts the roles that fit your skills first."}
              action={
                <span className="flex flex-wrap justify-center gap-2">
                  <Button size="sm" onClick={refresh} disabled={refreshing}>
                    <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /> {refreshing ? "Searching…" : "Find roles now"}
                  </Button>
                  <Link href="/profile" className={buttonClass("outline", "sm")}>
                    Add your skills
                  </Link>
                </span>
              }
            />
          )}
        </div>
      </div>

      <aside aria-label="Events" className="order-3">
        <UpcomingEventsCard events={(events.data?.items ?? []).slice(0, 3).map(toRailEvent)} />
      </aside>
    </div>
  );
}
