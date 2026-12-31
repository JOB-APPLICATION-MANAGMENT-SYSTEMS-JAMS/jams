"use client";

/**
 * Problems - the trade board behind the Discover feed's "Problems" tab.
 *
 * A 220px filter rail on the left, two columns of cards on the right, exactly as
 * measured off the reference. Every control is live: trade, distance, urgency,
 * budget and poster type all narrow the list and the count on the orange button
 * updates with it. Saved and applied marks are local UI state until the problems
 * API exists.
 */
import * as React from "react";
import { Bookmark, Check, ChevronDown, Clock, ImageIcon, MapPin, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { Chip } from "@/components/ui/display";
import { toast } from "@/hooks/use-toast";
import {
  PROBLEMS,
  TRADES,
  URGENCIES,
  YOUR_TRADE,
  budgetLabel,
  type Problem,
} from "@/features/problems/problems-data";

type Tab = "trade" | "all" | "saved" | "past";
type Sort = "newest" | "budget" | "nearest";
type Urgency = (typeof URGENCIES)[number];

function CheckRow({ checked, onChange, label, hint }: { checked: boolean; onChange: () => void; label: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} onClick={onChange} className="flex w-full items-center gap-2 py-[5px] text-left">
      <span
        className={cn(
          "grid h-[15px] w-[15px] shrink-0 place-items-center rounded-[3px] border transition-colors",
          checked ? "border-primary bg-primary text-white" : "border-[#C9D2DB] bg-white dark:bg-card"
        )}
      >
        {checked && <Check className="h-2.5 w-2.5" strokeWidth={3.4} />}
      </span>
      <span className="text-[11.5px] font-medium text-[#3F4A55] dark:text-foreground">{label}</span>
      {hint}
    </button>
  );
}

function FilterGroup({ label, children, divided = true }: { label: string; children: React.ReactNode; divided?: boolean }) {
  return (
    <div className={cn(divided && "mt-3 border-t border-border pt-3")}>
      <p className="mb-1.5 text-[11px] font-bold text-[#3F4A55] dark:text-foreground">{label}</p>
      {children}
    </div>
  );
}

function ProblemArt() {
  return (
    <div
      className="problem-art grid h-[86px] w-[86px] shrink-0 place-items-center overflow-hidden rounded-[9px]"
      aria-hidden
    >
      <ImageIcon className="h-5 w-5 text-[#9FAAB5]" strokeWidth={1.5} />
    </div>
  );
}

export default function ProblemsPage() {
  const [tab, setTab] = React.useState<Tab>("trade");
  const [trades, setTrades] = React.useState<Problem["trade"][]>([YOUR_TRADE]);
  const [distance, setDistance] = React.useState(25);
  const [urgency, setUrgency] = React.useState<Urgency>("Any");
  const [budgetMin, setBudgetMin] = React.useState("");
  const [budgetMax, setBudgetMax] = React.useState("");
  const [verifiedOnly, setVerifiedOnly] = React.useState(true);
  const [companiesOnly, setCompaniesOnly] = React.useState(false);
  const [sort, setSort] = React.useState<Sort>("newest");
  const [saved, setSaved] = React.useState<string[]>(["problem-2"]);
  const [applied, setApplied] = React.useState<string[]>([]);
  const [visible, setVisible] = React.useState(6);
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const results = React.useRef<HTMLDivElement>(null);

  const tradeCount = PROBLEMS.filter((problem) => problem.trade === YOUR_TRADE).length;

  const filtered = React.useMemo(() => {
    if (tab === "past") return [];
    if (tab === "saved") return PROBLEMS.filter((problem) => saved.includes(problem.id));

    let list = PROBLEMS.filter((problem) => problem.distanceKm <= distance);
    if (tab === "trade" && trades.length) list = list.filter((problem) => trades.includes(problem.trade));
    if (urgency !== "Any") list = list.filter((problem) => problem.urgency === urgency);
    const min = Number(budgetMin);
    const max = Number(budgetMax);
    if (budgetMin && Number.isFinite(min)) list = list.filter((problem) => (problem.budgetMax ?? Infinity) >= min);
    if (budgetMax && Number.isFinite(max)) list = list.filter((problem) => (problem.budgetMin ?? 0) <= max);
    if (verifiedOnly) list = list.filter((problem) => problem.verified);
    if (companiesOnly) list = list.filter((problem) => problem.company);

    return [...list].sort((a, b) => {
      if (sort === "budget") return (b.budgetMax ?? b.budgetMin ?? 0) - (a.budgetMax ?? a.budgetMin ?? 0);
      if (sort === "nearest") return a.distanceKm - b.distanceKm;
      return a.hoursAgo - b.hoursAgo;
    });
  }, [tab, saved, distance, trades, urgency, budgetMin, budgetMax, verifiedOnly, companiesOnly, sort]);

  const shown = filtered.slice(0, visible);

  const toggleTrade = (trade: Problem["trade"]) =>
    setTrades((current) => (current.includes(trade) ? current.filter((item) => item !== trade) : [...current, trade]));

  const toggleSaved = (id: string) => setSaved((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  const apply = (problem: Problem) => {
    setApplied((current) => (current.includes(problem.id) ? current : [...current, problem.id]));
    toast(`Application sent for “${problem.title}”`, "success");
  };

  const clearAll = () => {
    setTrades([YOUR_TRADE]);
    setDistance(25);
    setUrgency("Any");
    setBudgetMin("");
    setBudgetMax("");
    setVerifiedOnly(true);
    setCompaniesOnly(false);
  };

  return (
    <div className="mx-auto w-full max-w-[1080px]">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[28px]">Problems</h1>
          <p className="mt-1 text-[12px] text-muted-foreground sm:text-[12.5px]">
            {tab === "past"
              ? "Problems you applied to, kept once they close"
              : `${filtered.length} open problem${filtered.length === 1 ? "" : "s"} within ${distance} km of Port Harcourt`}
          </p>
        </div>
        <label className="relative inline-flex items-center">
          <span className="sr-only">Sort problems</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className="h-9 cursor-pointer appearance-none rounded-[10px] border border-border bg-white pl-3 pr-8 text-[11.5px] font-semibold text-foreground outline-none focus:border-primary dark:bg-card"
          >
            <option value="newest">Newest first</option>
            <option value="budget">Highest budget</option>
            <option value="nearest">Nearest first</option>
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-[#7C8894]" />
        </label>
      </header>
      {/* PROBLEMS is sample data until there is an API; nobody should turn up for one of these */}
      <p className="mt-3 rounded-[10px] bg-[#FFF3E9] px-3 py-2 text-[12px] text-[#8A4310]">These are example jobs that show how the board will work. Applying does not contact anybody yet.</p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Chip active={tab === "trade"} onClick={() => setTab("trade")}>
          For your trade <span className={cn("text-[10px]", tab === "trade" ? "text-white/70" : "text-muted-foreground")}>{tradeCount}</span>
        </Chip>
        <Chip active={tab === "all"} onClick={() => setTab("all")}>
          All trades
        </Chip>
        <Chip active={tab === "saved"} onClick={() => setTab("saved")}>
          Saved <span className={cn("text-[10px]", tab === "saved" ? "text-white/70" : "text-muted-foreground")}>{saved.length}</span>
        </Chip>
        <Chip active={tab === "past"} onClick={() => setTab("past")}>
          Past
        </Chip>
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside aria-label="Filters" className="rounded-2xl border border-border bg-card p-4 shadow-[0_1px_2px_rgb(16_24_40/0.04)]">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-bold">Filters</p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                aria-expanded={filtersOpen}
                className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-primary lg:hidden"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> {filtersOpen ? "Hide" : "Show"}
              </button>
              <button type="button" onClick={clearAll} className="text-[10.5px] font-semibold text-primary hover:underline">
                Clear all
              </button>
            </div>
          </div>

          <div className={cn("lg:block", filtersOpen ? "block" : "hidden")}>
          <FilterGroup label="Trade" divided={false}>
            <div className="mt-1">
              {TRADES.map((trade) => (
                <CheckRow
                  key={trade}
                  checked={trades.includes(trade)}
                  onChange={() => toggleTrade(trade)}
                  label={trade}
                  hint={
                    trade === YOUR_TRADE ? (
                      <span className="ml-auto rounded-full border border-border px-1.5 py-[2px] text-[8px] font-semibold text-[#6C7885]">Your trade</span>
                    ) : undefined
                  }
                />
              ))}
            </div>
          </FilterGroup>

          <FilterGroup label="Distance">
            <input
              type="range"
              min={1}
              max={100}
              value={distance}
              onChange={(e) => setDistance(Number(e.target.value))}
              aria-label={`Maximum distance, ${distance} kilometres`}
              className="mt-2 h-1 w-full cursor-pointer appearance-none rounded-full accent-[#FF8532]"
            />
            <div className="mt-1 flex items-center justify-between text-[9px] text-muted-foreground">
              <span>1 km</span>
              <span className="font-bold text-foreground">Within {distance} km</span>
              <span>100 km</span>
            </div>
          </FilterGroup>

          <FilterGroup label="Urgency">
            <div className="mt-1 flex flex-wrap gap-1.5">
              {URGENCIES.map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={urgency === item}
                  onClick={() => setUrgency(item)}
                  className={cn(
                    "rounded-full border px-3 py-[5px] text-[10.5px] font-semibold transition-colors",
                    urgency === item
                      ? "border-[#FFD3B0] bg-[#FFF1E6] text-[#C25E12] dark:border-[#57351F] dark:bg-[#3A2415] dark:text-[#FFB27A]"
                      : "border-border bg-white text-[#5C6975] hover:border-ink/20 hover:text-foreground dark:bg-card"
                  )}
                >
                  {item}
                </button>
              ))}
            </div>
          </FilterGroup>

          <FilterGroup label="Budget (₦)">
            <div className="mt-1 flex items-center gap-1.5">
              <input
                value={budgetMin}
                onChange={(e) => setBudgetMin(e.target.value.replace(/[^\d]/g, ""))}
                inputMode="numeric"
                placeholder="Min"
                aria-label="Minimum budget"
                className="h-9 min-w-0 flex-1 rounded-[9px] border border-input bg-white px-2.5 text-[11px] outline-none placeholder:text-[#9AA5B1] focus:border-primary dark:bg-card"
              />
              <span className="text-[10px] text-muted-foreground">to</span>
              <input
                value={budgetMax}
                onChange={(e) => setBudgetMax(e.target.value.replace(/[^\d]/g, ""))}
                inputMode="numeric"
                placeholder="Max"
                aria-label="Maximum budget"
                className="h-9 min-w-0 flex-1 rounded-[9px] border border-input bg-white px-2.5 text-[11px] outline-none placeholder:text-[#9AA5B1] focus:border-primary dark:bg-card"
              />
            </div>
          </FilterGroup>

          <FilterGroup label="Posted by">
            <CheckRow checked={verifiedOnly} onChange={() => setVerifiedOnly((v) => !v)} label="Verified hires only" />
            <CheckRow checked={companiesOnly} onChange={() => setCompaniesOnly((v) => !v)} label="Companies" />
          </FilterGroup>

          <button
            type="button"
            onClick={() => {
              setFiltersOpen(false);
              results.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            className="press mt-4 h-9 w-full rounded-full bg-primary text-[11.5px] font-semibold text-white transition hover:brightness-[0.97]"
          >
            Show {filtered.length} problems
          </button>
          </div>
        </aside>

        <div ref={results} className="min-w-0 scroll-mt-24">
          {shown.length === 0 ? (
            <div className="grid place-items-center rounded-2xl border border-border bg-card px-6 py-16 text-center">
              <ImageIcon className="h-7 w-7 text-[#A3AFBB]" strokeWidth={1.5} />
              <p className="mt-2 text-[14px] font-semibold">{tab === "past" ? "No past problems" : "Nothing matches those filters"}</p>
              <p className="mt-1 max-w-sm text-[12px] text-muted-foreground">
                {tab === "past" ? "Problems you applied to will move here after they close." : "Widen the distance or clear a filter to see more work in your trade."}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {shown.map((problem) => {
                const isSaved = saved.includes(problem.id);
                const isApplied = applied.includes(problem.id);
                return (
                  <article key={problem.id} className="relative rounded-2xl border border-border bg-card p-3 shadow-[0_1px_2px_rgb(16_24_40/0.04)]">
                    <button
                      type="button"
                      onClick={() => toggleSaved(problem.id)}
                      aria-pressed={isSaved}
                      aria-label={isSaved ? "Remove bookmark" : "Save problem"}
                      className="absolute right-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-md text-[#8C98A4] transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <Bookmark className={cn("h-4 w-4", isSaved && "fill-[#F5B416] text-[#F5B416]")} strokeWidth={1.8} />
                    </button>

                    <div className="flex gap-3">
                      <ProblemArt />
                      <div className="min-w-0 flex-1 pr-6">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "rounded-full px-2.5 py-[3px] text-[9.5px] font-semibold",
                              problem.urgency === "Urgent" ? "bg-[#FDF3D8] text-[#B07E14]" : "bg-[#F4F6F8] text-[#5C6975]"
                            )}
                          >
                            {problem.urgency}
                          </span>
                          <span className="rounded-full border border-border px-2.5 py-[3px] text-[9.5px] font-semibold text-[#5C6975]">{problem.trade}</span>
                          {problem.verified && (
                            <span className="rounded-full bg-[#EAF8F0] px-2.5 py-[3px] text-[9.5px] font-semibold text-[#237A4A]">
                              {problem.company ? "Verified company" : "Verified hire"}
                            </span>
                          )}
                        </div>
                        <h2 className="mt-2 text-[14px] font-bold leading-snug tracking-[-0.01em]">{problem.title}</h2>
                        <p className="mt-1 line-clamp-2 text-[11.5px] leading-[1.5] text-muted-foreground">{problem.body}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" strokeWidth={1.8} /> {problem.area} · {problem.distanceKm} km
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" strokeWidth={1.8} /> {problem.posted}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-end justify-between gap-3 border-t border-border pt-3">
                      <div className="min-w-0">
                        <p className="text-[12px] font-bold leading-tight">{budgetLabel(problem)}</p>
                        <p className="mt-0.5 text-[9.5px] text-muted-foreground">{problem.applicants} applicants</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => apply(problem)}
                        disabled={isApplied}
                        className={cn(
                          "inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-4 text-[11px] font-semibold transition",
                          isApplied
                            ? "border border-[#C9EBD8] bg-[#EAF8F0] text-[#237A4A]"
                            : "bg-primary text-white shadow-[0_5px_14px_-9px_rgba(255,122,24,0.9)] hover:brightness-[0.97]"
                        )}
                      >
                        {isApplied && <Check className="h-3 w-3" strokeWidth={3} />}
                        {isApplied ? "Applied" : "Apply Now"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {shown.length > 0 && visible < filtered.length && (
            <div className="mt-5 flex justify-center">
              <button
                type="button"
                onClick={() => setVisible((v) => v + 4)}
                className="h-9 rounded-full border border-border bg-white px-5 text-[11.5px] font-semibold text-foreground transition-colors hover:border-ink/25 hover:bg-muted dark:bg-card"
              >
                Load more problems
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
