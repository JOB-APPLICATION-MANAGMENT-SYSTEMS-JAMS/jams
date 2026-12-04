"use client";

/**
 * Hirers - jobs posted *on JAMS*, not aggregated from boards.
 *
 * The difference is the whole page. An aggregated listing is something you apply
 * to elsewhere; a platform listing was written by a person or company here, so it
 * can be ranked against your profile, tracked with one button, and answered with
 * an email address that actually exists.
 *
 * The page asks for a profession once when needed, then ranks local business
 * opportunities against that field and the viewer's skills.
 */
import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Briefcase,
  CalendarClock,
  Check,
  MapPin,
  Plus,
  Search,
  SlidersHorizontal,
  Wifi,
} from "lucide-react";
import { appFetch } from "@/lib/api";
import { qk } from "@/lib/queries";
import type { HirersResponse, PlatformJob } from "@/types";
import { Badge, Button, Card, Chip, Input, Label, Skeleton } from "@/components/ui/base";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { PageShell } from "@/components/ui/layout";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/hooks/use-toast";
import { fmt } from "@/lib/utils";

const CURRENCY: Record<string, string> = { NGN: "₦", USD: "$", GBP: "£", EUR: "€", KES: "KSh", GHS: "₵" };

function compact(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}m`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}

function salary(job: PlatformJob) {
  if (!job.salary) return "Salary not stated";
  const sym = CURRENCY[job.salary.currency] ?? `${job.salary.currency} `;
  return `${sym}${compact(job.salary.min)}${job.salary.max ? ` - ${sym}${compact(job.salary.max)}` : "+"} / year`;
}

export default function HirersPage() {
  return (
    <React.Suspense fallback={null}>
      <HirersPageInner />
    </React.Suspense>
  );
}

function HirersPageInner() {
  const router = useRouter();
  const [text, setText] = React.useState("");
  const [q, setQ] = React.useState("");
  const [seniority, setSeniority] = React.useState("");
  const [remote, setRemote] = React.useState(false);
  const [showFilters, setShowFilters] = React.useState(false);
  // null = follow the API. Deriving this instead of setting it in an effect keeps
  // the first paint of the prompt in the same render as the data that needs it.
  const [askChoice, setAskChoice] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  const queryParams = {
    q: q || undefined,
    seniority: seniority || undefined,
    remote: remote ? "true" : undefined,
  };
  const jobs = useQuery<HirersResponse>({
    queryKey: qk.hirersList(queryParams),
    queryFn: () => appFetch("/hirers/jobs", { params: queryParams, _auth: true }),
    staleTime: 30_000,
  });

  // no profession → ask before showing a wall of unrelated roles
  const needsProfession = jobs.data?.viewer.needs_profession ?? false;
  const asking = askChoice ?? needsProfession;

  const track = useMutation({
    mutationFn: (job: PlatformJob) =>
      appFetch("/applications", {
        method: "POST",
        body: {
          company_name: job.company,
          role_title: job.title,
          status: "saved",
          source: "hirers",
          url: job.contact_email ? `mailto:${job.contact_email}` : null,
          notes: job.demo ? "Platform listing (demo data)" : "Posted on JAMS",
          tags: job.tags.slice(0, 4),
        },
        _auth: true,
      }),
    meta: { invalidates: [["applications"], ["analytics"]], errorFallback: "Could not add it to the tracker" },
    onSuccess: () => toast("Saved to your tracker", "success"),
  });

  const profession = jobs.data?.viewer.profession ?? "";

  return (
    <PageShell>
      <header className="animate-fade-in-up">
        <h1 className="font-display text-[26px] font-extrabold leading-tight tracking-tight text-foreground sm:text-[32px]">
          Opportunities with African businesses
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Find work from Nigerian and African businesses, including freelance and contract opportunities matched to your skills.
        </p>
      </header>

      {needsProfession && !asking && (
        <Card className="border-ember/40 bg-ember/8 p-4">
          <p className="text-sm font-semibold">Tell us your field to see roles that fit</p>
          <p className="mt-1 text-xs text-muted-foreground">Choose your field to rank opportunities against your skills.</p>
          <Button size="sm" className="mt-3" onClick={() => setAskChoice(true)}>
            Choose my field
          </Button>
        </Card>
      )}

      {/* search + filters */}
      <div className="glass-sheet z-20 rounded-2xl p-3 sm:sticky sm:top-[68px]">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Search ${profession || "roles"} - company, title, skill…`}
              aria-label="Search platform jobs"
              className="pl-9"
            />
          </div>
          <Button
            variant="outline"
            size="icon"
            className="shrink-0"
            onClick={() => setShowFilters((v) => !v)}
            aria-label="Filters"
            aria-expanded={showFilters}
            title="Filters"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </Button>
        </div>

        <div className="fade-x -mx-1 mt-2 flex snap-x items-center gap-1.5 overflow-x-auto px-1 pb-0.5 no-scrollbar sm:mx-0 sm:px-0">
          <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {profession || "field"}
          </span>
          {jobs.data ? (
            <span className="shrink-0 whitespace-nowrap text-[11px] text-muted-foreground">
              {jobs.data.total} role{jobs.data.total === 1 ? "" : "s"} · {jobs.data.demo ? "includes demo listings" : "all live"}
            </span>
          ) : (
            <span className="text-[11px] text-muted-foreground">loading…</span>
          )}
          {(seniority || remote || q) && (
            <button
              type="button"
              onClick={() => {
                setSeniority("");
                setRemote(false);
                setText("");
                setQ("");
              }}
              className="ml-auto shrink-0 text-[11px] font-semibold text-accent hover:underline"
            >
              reset
            </button>
          )}
        </div>

        {showFilters && (
          <div className="mt-2 grid gap-3 border-t border-border pt-3 sm:grid-cols-[1fr_auto]">
            <div className="min-w-0">
              <Label>Seniority</Label>
              <div className="flex flex-wrap gap-1.5">
                {["junior", "mid", "senior", "staff"].map((s) => (
                  <Chip key={s} active={seniority === s} onClick={() => setSeniority(seniority === s ? "" : s)}>
                    {s}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <Label>Remote</Label>
              <Chip active={remote} onClick={() => setRemote((v) => !v)}>
                <Wifi className="h-3 w-3" /> Remote only
              </Chip>
            </div>
          </div>
        )}
      </div>

      {jobs.isPending ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      ) : jobs.error ? (
        <ErrorState error={jobs.error} onRetry={() => jobs.refetch()} />
      ) : (jobs.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          icon={<Briefcase className="h-6 w-6" />}
          title={q || seniority || remote ? "No opportunities under those filters" : "No opportunities available"}
          description={
            q || seniority || remote
              ? "Adjust your search or filters to see more opportunities."
              : "New opportunities from Nigerian and African businesses will appear here."
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {jobs.data!.items.map((job, i) => (
            <JobListing
              key={job.id}
              job={job}
              index={i}
              onTrack={() => track.mutate(job)}
              tracking={track.isPending && track.variables?.id === job.id}
              onOpen={() => router.push("/tracker")}
            />
          ))}
        </div>
      )}

      <ProfessionDialog open={asking} onClose={() => setAskChoice(false)} current={profession} options={jobs.data?.professions ?? []} />
    </PageShell>
  );
}

function JobListing({
  job,
  index,
  onTrack,
  tracking,
  onOpen,
}: {
  job: PlatformJob;
  index: number;
  onTrack: () => void;
  tracking?: boolean;
  onOpen: () => void;
}) {
  const [tracked, setTracked] = React.useState(false);
  return (
    <Card className="animate-stagger flex flex-col p-4 sm:p-5" style={{ "--i": Math.min(index, 8) } as React.CSSProperties}>
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-border bg-muted font-display text-sm font-extrabold">
          {job.company.slice(0, 2).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h2 className="font-display text-base font-bold leading-tight">{job.title}</h2>
            {!job.demo && <Badge tone="mint">on JAMS</Badge>}
            {job.mine && <Badge tone="orchid">yours</Badge>}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {job.company} · {job.employment_type} · {job.seniority ?? "any level"}
          </p>
        </div>
        <span className="shrink-0 text-right">
          <span className="block text-[10px] uppercase tracking-wider text-muted-foreground">match</span>
          <span className="tnum font-display text-lg font-extrabold">{job.match.score}</span>
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <MapPin className="h-3 w-3" /> {job.location || "Location flexible"}
        </span>
        {job.remote && (
          <span className="inline-flex items-center gap-1">
            <Wifi className="h-3 w-3" /> Remote
          </span>
        )}
        <span className="font-semibold text-foreground">{salary(job)}</span>
      </div>

      {job.match.reasons.length > 0 && (
        <p className="mt-2 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
          <span className="font-semibold text-foreground">why this ranks:</span> {job.match.reasons.join(" · ")}
        </p>
      )}

      <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{job.description}</p>

      {job.tags.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1">
          {job.tags.slice(0, 5).map((t) => (
            <span key={t} className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              {t}
            </span>
          ))}
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <span className="text-[10px] text-muted-foreground">{fmt.ago(job.posted_at)}</span>
        <div className="ml-auto flex items-center gap-1.5">
          {job.contact_email && (
            <a
              href={`mailto:${job.contact_email}?subject=${encodeURIComponent(`Application: ${job.title}`)}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-[13px] font-medium transition-colors hover:border-ember/50 hover:bg-ember/10"
            >
              <ArrowUpRight className="h-3.5 w-3.5" /> Apply
            </a>
          )}
          <Button
            size="sm"
            variant={tracked ? "secondary" : "azure"}
            disabled={tracking || tracked}
            onClick={() => {
              onTrack();
              setTracked(true);
            }}
          >
            {tracked ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {tracked ? "Tracked" : "Track"}
          </Button>
          {tracked && (
            <Button size="sm" variant="ghost" onClick={onOpen} title="Open the tracker">
              Open
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

/* ─────────────────────────── the profession ask ──────────────────────── */

function ProfessionDialog({
  open,
  onClose,
  current,
  options,
}: {
  open: boolean;
  onClose: () => void;
  current: string;
  options: string[];
}) {
  const [value, setValue] = React.useState(current);
  const [touched, setTouched] = React.useState(false);
  const shown = touched ? value : current;

  const save = useMutation({
    mutationFn: () => appFetch("/hirers/profession", { method: "POST", body: { profession: shown }, _auth: true }),
    meta: { invalidates: [["hirers"], ["people"], ["profile"]], errorFallback: "Could not save your field" },
    onSuccess: () => {
      toast("Field saved - the list is ranked for you now", "success");
      onClose();
    },
  });

  return (
    <Modal open={open} onClose={onClose} label="Your profession" className="max-w-md">
      <p className="font-display text-lg font-bold">What do you do?</p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        This helps rank opportunities for your skills and is stored on your profile.
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {options.slice(0, 10).map((p) => (
          <Chip
            key={p}
            active={shown === p}
            onClick={() => {
              setTouched(true);
              setValue(p);
            }}
          >
            {p}
          </Chip>
        ))}
      </div>
      <div className="mt-3">
        <Label>Or type it</Label>
        <Input
          value={shown}
          onChange={(e) => {
            setTouched(true);
            setValue(e.target.value);
          }}
          placeholder="e.g. frontend engineer"
          autoFocus
        />
      </div>
      <div className="mt-4 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
          <CalendarClock className="h-3 w-3" /> used to personalize your results
        </span>
        <Button variant="azure" onClick={() => save.mutate()} disabled={save.isPending || !shown.trim()}>
          {save.isPending ? "Saving…" : "Use this field"}
        </Button>
      </div>
    </Modal>
  );
}
