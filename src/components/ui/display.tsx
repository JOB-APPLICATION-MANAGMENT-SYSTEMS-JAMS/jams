"use client";

/**
 * Display atoms: surfaces, labels, figures and the pager.
 *
 * These are the pieces that make a number or a status *readable* rather than the
 * pieces that lay a page out (see `layout.tsx`) or take input (see `input.tsx`).
 * They share one rule: every tone is a rung of the same hue, so a badge reads as a
 * level of emphasis rather than as a different colour.
 */
import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

/* -------------------------------- Card --------------------------------- */
export function Card({ className, interactive, ...props }: React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgb(16_24_40/0.04)]",
        interactive && "cursor-pointer transition-colors hover:border-ink/15",
        className
      )}
      {...props}
    />
  );
}

/* -------------------------------- Badge -------------------------------- */
export function Badge({
  className,
  tone = "neutral",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: "neutral" | "mint" | "azure" | "orchid" | "amber" | "rose" }) {
  /* every tone is a rung of the same hue: the badge reads as a *level* of
     emphasis, and the neutral rung is the only hue-free one (used for "stop"). */
  const tones = {
    neutral: "bg-muted text-muted-foreground border-transparent",
    mint: "bg-[#EAF8F0] text-[#237A4A] border-[#C9EBD8] dark:bg-[#123326] dark:text-[#7FD6A4] dark:border-[#1E4B36]",
    azure: "bg-[#FFF1E6] text-[#C25E12] border-[#FFDCC2] dark:bg-[#3A2415] dark:text-[#FFB27A] dark:border-[#57351F]",
    orchid: "bg-[#EEF2F5] text-[#4A5866] border-[#DEE5EB] dark:bg-[#1E262E] dark:text-[#B7C3CE] dark:border-[#2B3640]",
    amber: "bg-[#FDF6DC] text-[#9A7413] border-[#F2E6BC] dark:bg-[#332B12] dark:text-[#E5C86A] dark:border-[#4A3E1C]",
    rose: "bg-ink/[0.06] text-foreground border-ink/20",
  };
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", tones[tone], className)}
      {...props}
    />
  );
}

/* ------------------------------ Skeleton ------------------------------- */
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("skeleton", className)} {...props} />;
}

/* --------------------------------- Kbd --------------------------------- */
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd className={cn("pointer-events-none inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-border bg-muted px-1.5 font-mono text-[10px] font-semibold text-muted-foreground", className)}>
      {children}
    </kbd>
  );
}

/* ----------------------------- ProgressBar ----------------------------- */
export function ProgressBar({ value, className, gradient = false }: { value: number; className?: string; gradient?: boolean }) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-[#EDF0F3] dark:bg-muted", className)}>
      <div
        className={cn("h-full rounded-full transition-[width] duration-700 ease-out", gradient ? "bg-[image:var(--gradient-brand)]" : "bg-primary")}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

/* ------------------------------ IconChip -------------------------------- */
export function IconChip({ children, tone = "mint", className }: { children: React.ReactNode; tone?: "mint" | "azure" | "orchid" | "amber" | "rose" | "slate"; className?: string }) {
  const tones = {
    mint: "bg-ember/16 text-ember-ink dark:text-ember-soft",
    azure: "bg-ember/20 text-ember-deep dark:text-ember",
    orchid: "bg-ink/10 text-ink",
    amber: "bg-ember-soft/24 text-ember-ink dark:text-ember-soft",
    rose: "bg-ink/8 text-foreground",
    slate: "bg-muted text-muted-foreground",
  };
  return <span className={cn("inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-[var(--dur-3)] ease-[var(--ease-spring)]", tones[tone], className)}>{children}</span>;
}

/* -------------------------------- Chip ---------------------------------- */
/**
 * A filter chip. One look for every filterable list in the product: a glass pill
 * that charges with the accent when `active`, and is announced as pressed.
 *
 * Replaces the hand-rolled chips that used to differ per page (bordered boxes in
 * one place, tinted rounds in another, `glass-tab` groups in a third) - on the
 * Discover screen alone four idioms sat within 200px of each other.
 */
export function Chip({
  active,
  children,
  onClick,
  title,
  className,
  tone = "ink",
}: {
  active?: boolean;
  children: React.ReactNode;
  onClick?: () => void;
  title?: string;
  className?: string;
  /** active paint: `ink` is the reference's dark filter tab, `soft` the pale
   *  orange urgency pill. Both are selected states, just at different volumes. */
  tone?: "ink" | "soft";
}) {
  return (
    <button
      type="button"
      aria-pressed={!!active}
      onClick={onClick}
      title={title}
      className={cn(
        // 36px on a phone, compact on a mouse: a filter pill is a primary control
        // on touch, and a 27px pill is a coin toss with a thumb.
        "inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border bg-white px-3 py-1.5 text-[11px] font-semibold dark:bg-card",
        "transition-all duration-[var(--dur-2)] ease-[var(--ease-out)] active:scale-[0.97] sm:min-h-0 sm:px-3 sm:py-1.5",
        active && tone === "soft"
          ? "border-[#FFD3B0] bg-[#FFF1E6] text-[#C25E12] dark:border-[#57351F] dark:bg-[#3A2415] dark:text-[#FFB27A]"
          : active
            ? "border-ink bg-ink text-white"
            : "border-border text-muted-foreground hover:border-ink/20 hover:text-foreground",
        className
      )}
    >
      {children}
    </button>
  );
}

/* --------------------------------- Stat --------------------------------- */
/** Label / value / hint in one block, used by victory totals, drawers and summaries. */
export function Stat({ label, value, hint, className }: { label: React.ReactNode; value: React.ReactNode; hint?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-xl border border-border bg-muted/40 px-3 py-2.5", className)}>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="hero-num mt-1 text-2xl text-foreground">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <hr className={cn("divider-ember", className)} />;
}

/** Prev / numbered pages / next, plus a "showing x–y of z" line. Reused by every list view. */
export function Pager({
  page,
  pageSize,
  totalCount,
  onPage,
  className,
}: {
  page: number;
  pageSize: number;
  totalCount: number;
  onPage: (page: number) => void;
  className?: string;
}) {
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  if (totalPages <= 1) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(totalCount, page * pageSize);

  // window of page numbers around the current one: 1 … 4 5 6 … 20
  const pages: number[] = [];
  for (const p of [1, page - 1, page, page + 1, totalPages]) {
    if (p >= 1 && p <= totalPages && !pages.includes(p)) pages.push(p);
  }
  pages.sort((a, b) => a - b);

  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3", className)}>
      <p className="text-xs text-muted-foreground">
        Showing <span className="tnum font-semibold">{from}–{to}</span> of <span className="tnum font-semibold">{totalCount}</span>
      </p>
      <div className="flex items-center gap-1">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Prev
        </Button>
        {pages.map((p, i) => (
          <React.Fragment key={p}>
            {i > 0 && pages[i - 1] !== p - 1 && <span className="px-1 text-xs text-muted-foreground">…</span>}
            <Button size="sm" variant={p === page ? "azure" : "ghost"} onClick={() => onPage(p)} className="tnum">
              {p}
            </Button>
          </React.Fragment>
        ))}
        <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}
