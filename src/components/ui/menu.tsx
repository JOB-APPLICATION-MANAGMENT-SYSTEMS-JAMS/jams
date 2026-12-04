"use client";

/**
 * The two controls that let someone choose from a set: a filtering combobox for
 * long lists and the sliding segmented control for short ones.
 *
 * Both are keyboard-first - the combobox keeps focus on its input while the list
 * is open (so the blur handler cannot race the click) and the segmented control is
 * a real `role="tablist"` whose segments are buttons.
 */
import * as React from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/* ------------------------------ Combobox ------------------------------- */
/** Type-to-filter select for long lists (countries, 90+ entries). A native
 *  <select> forces an alphabetical scroll hunt past ~15 items (§6); this filters
 *  as you type, keeps the selected value visible, and stays keyboard-reachable
 *  (Enter picks the top match, Escape closes, the rows are real buttons). */
export function Combobox({
  value,
  onChange,
  options,
  placeholder = "Search…",
  ariaLabel,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const wrap = React.useRef<HTMLDivElement>(null);
  const listId = React.useId();
  const selected = options.find((o) => o.value === value);
  const needle = q.trim().toLowerCase();
  const filtered = needle ? options.filter((o) => o.label.toLowerCase().includes(needle)) : options;

  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
    setQ("");
  };

  // close on any pointer press outside the wrapper
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  return (
    <div ref={wrap} className={cn("relative", className)}>
      <input
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-haspopup="listbox"
        aria-autocomplete="list"
        aria-label={ariaLabel}
        value={open ? q : (selected?.label ?? "")}
        placeholder={selected?.label ? selected.label : placeholder}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => {
          setOpen(true);
          setQ("");
        }}
        onBlur={(e) => {
          if (!wrap.current?.contains(e.relatedTarget as Node)) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setOpen(false);
            setQ("");
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (filtered.length) pick(filtered[0].value);
          }
        }}
        className={cn(
          "h-10 w-full rounded-[10px] border border-input bg-white px-3.5 text-[13px] text-foreground placeholder:text-muted-foreground dark:bg-card",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          className
        )}
      />
      {open && (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-auto rounded-xl border border-border bg-card py-1 shadow-[0_18px_44px_-24px_rgb(16_24_40/0.3)]">
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-xs text-muted-foreground">No match for “{q.trim()}”</li>
          ) : (
            filtered.map((o) => (
              <li key={o.value} role="option" aria-selected={o.value === value}>
                <button
                  type="button"
                  // keep focus on the input so the blur handler doesn't race the click
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(o.value)}
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left text-sm",
                    o.value === value ? "bg-muted font-semibold text-foreground" : "text-foreground hover:bg-muted"
                  )}
                >
                  <span className="truncate">{o.label}</span>
                  {o.value === value && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/* --------------------------- SegmentedControl --------------------------- */
/**
 * The one switch in the product. Everything that used to be a bespoke row of
 * pills (period, board/list, discover mode, remote, sort) comes through here.
 *
 * Three rules make it look right:
 *   1. segments are sized by their LABEL, not divided equally. Equal widths are
 *      what made "Pitch targets" and other long labels collide with their own
 *      indicator on a 342px track - the text has nowhere to go.
 *   2. the indicator is MEASURED (`offsetLeft`/`offsetWidth`) instead of guessed
 *      from `100% / n`, so it lands on the label it belongs to at any font size,
 *      any viewport and after webfonts swap in.
 *   3. the track is recessed (inset shadow) and the indicator is a raised pill,
 *      so the selected segment reads as physical rather than as a stray button.
 *
 * If the labels still exceed the available width (a phone at 360px, long copy)
 * the wrapper scrolls sideways with the same fade every chip rail uses, instead
 * of clipping the last option or pushing the indicator off its own label.
 */
const useIsomorphicLayoutEffect = typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  className,
  size = "default",
  stretch = false,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode; title?: string }[];
  ariaLabel?: string;
  className?: string;
  size?: "sm" | "default";
  stretch?: boolean;
}) {
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const trackRef = React.useRef<HTMLDivElement>(null);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const itemRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const [box, setBox] = React.useState<{ left: number; width: number } | null>(null);

  // measure against the padding box: absolute children are placed from it, while
  // offsetLeft is an ROUNDED INTEGER and drifted the pill by a pixel. Rects on
  // both sides of the same comparison stay sub-pixel accurate.
  const measure = React.useCallback(() => {
    const track = trackRef.current;
    const el = itemRefs.current[index];
    if (!track || !el || !el.offsetWidth) return; // not laid out yet (hidden panel): keep the last good box
    const t = track.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    if (!b.width) return;
    const left = Math.round((b.left - t.left - track.clientLeft) * 100) / 100;
    const width = Math.round(b.width * 100) / 100;
    setBox((prev) => (prev && prev.left === left && prev.width === width ? prev : { left, width }));
  }, [index]);

  // before paint on every change, so the first frame is already aligned
  useIsomorphicLayoutEffect(measure, [measure]);

  // font swap / label change / container resize all change the geometry
  React.useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(track);
    const el = itemRefs.current[index];
    if (el) ro.observe(el);
    if (typeof document !== "undefined" && document.fonts) void document.fonts.ready.then(measure);
    return () => ro.disconnect();
  }, [measure, index, options.length]);

  // belt and braces: a viewport change (or a zoom) has to re-measure even when a
  // ResizeObserver is slow, blocked or unavailable - a stale pill on a control
  // this small reads as a bug, not as an animation
  React.useEffect(() => {
    const onResize = () => measure();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [measure]);

  // ...and re-measure after every commit. Segment widths only change when the
  // layout changes, and any re-render is then enough to catch up. setBox bails
  // out when nothing moved, so this never loops.
  React.useEffect(() => {
    measure();
  });

  // on a phone the chosen segment scrolls itself into view - horizontally, in the
  // wrapper only, so a control that starts below the fold never yanks the page
  React.useEffect(() => {
    const el = itemRefs.current[index];
    const wrap = wrapRef.current;
    if (!el || !wrap || wrap.scrollWidth <= wrap.clientWidth) return;
    const w = wrap.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    let next = wrap.scrollLeft;
    if (r.left < w.left) next += r.left - w.left - 8;
    else if (r.right > w.right) next += r.right - w.right + 8;
    if (next === wrap.scrollLeft) return;
    const smooth = typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    wrap.scrollTo({ left: next, behavior: smooth ? "smooth" : "auto" });
  }, [index]);

  return (
    <div
      ref={wrapRef}
      className={cn(
        // -m/p-1 cancels out: the visual gap to neighbouring controls is unchanged,
        // but the scroll box has 4px of room so the pill's shadow is never sliced off
        "fade-x no-scrollbar -m-1 flex max-w-full overflow-x-auto p-1",
        stretch ? "w-full" : "w-fit",
        className
      )}
    >
      <div
        ref={trackRef}
        role="tablist"
        aria-label={ariaLabel}
        className={cn(
          "relative flex shrink-0 rounded-full bg-[#EDF0F3] p-1 dark:bg-muted",
          stretch ? "w-full" : "w-fit"
        )}
      >
        {/* the travelling pill: placed by measurement, hidden until the first one */}
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-y-1 left-0 rounded-full bg-primary will-change-transform",
            "shadow-[0_2px_8px_-4px_rgba(255,122,24,0.7)]",
            "transition-[transform,width] duration-[var(--dur-3)] ease-[var(--ease-out)]",
            !box && "opacity-0"
          )}
          style={box ? { width: box.width, transform: `translateX(${box.left}px)` } : { width: 0 }}
        />
        {options.map((o, i) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              aria-selected={active}
              title={o.title}
              onClick={() => onChange(o.value)}
              className={cn(
                "touch-slop relative z-10 inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold capitalize transition-colors duration-[var(--dur-2)]",
                stretch ? "flex-1 basis-0" : "shrink-0",
                size === "sm" ? "px-2.5 py-2 text-[11px] sm:px-3 sm:py-1.5" : "px-2.5 py-2 text-[11px] sm:px-4 sm:py-1.5 sm:text-xs",
                active
                  ? "text-white"
                  : "text-muted-foreground hover:bg-foreground/[0.07] hover:text-foreground"
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
