"use client";

/**
 * The button, and the one place its contrast rule lives.
 *
 * Variants are semantic, not decorative: `outline` means "second choice",
 * `destructive` means "this cannot be undone", `azure` is the legacy name for the
 * primary call to action. Both `default` and `azure` now paint the reference's
 * orange, with white label text, because that is what every CTA in the design is.
 *
 * `buttonClass` is exported because navigation sometimes has to *look* like a
 * button without being one - a `<button>` nested inside an `<a>` is invalid HTML
 * and breaks middle-click.
 */
import * as React from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant = "default" | "destructive" | "outline" | "ghost" | "link" | "secondary" | "success" | "warning" | "azure" | "dark";
export type ButtonSize = "sm" | "default" | "lg" | "icon";

const buttonVariants: Record<ButtonVariant, string> = {
  default: "bg-primary text-primary-foreground hover:brightness-[0.96] shadow-[0_6px_16px_-10px_rgba(255,122,24,0.8)]",
  azure: "bg-primary text-primary-foreground hover:brightness-[0.96] shadow-[0_6px_16px_-10px_rgba(255,122,24,0.8)]",
  destructive: "bg-ink text-white hover:opacity-90",
  outline: "border border-[#DCE2E8] bg-white text-foreground hover:border-ink/25 hover:bg-muted dark:border-border dark:bg-card dark:hover:bg-muted",
  ghost: "text-muted-foreground hover:bg-muted hover:text-foreground",
  link: "text-primary underline-offset-4 hover:underline",
  secondary: "bg-muted text-foreground hover:bg-muted/70",
  success: "bg-success text-success-foreground hover:opacity-90",
  warning: "bg-warning text-warning-foreground hover:opacity-90",
  /* the inverse pill: used for the selected filter tab, never for a page CTA */
  dark: "bg-ink text-white hover:opacity-90",
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-8 px-3.5 text-[12px]",
  default: "h-10 px-4 text-[13px]",
  lg: "h-11 px-5 text-sm",
  icon: "h-9 w-9",
};

/** Same classes as <Button>, for <Link>/<a> navigation that must not wrap a <button>. */
export function buttonClass(variant: ButtonVariant = "default", size: ButtonSize = "default") {
  return cn(
    "inline-flex cursor-pointer items-center justify-center gap-2 rounded-full font-semibold transition-all duration-[var(--dur-2)] ease-[var(--ease-out)]",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    "active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50",
    // sm/icon are thumb-marginal: coarse-pointer CSS raises them to a 44px floor
    (size === "sm" || size === "icon") && "touch-target",
    buttonVariants[variant],
    buttonSizes[size]
  );
}

export const Button = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }
>(function Button({ className, variant = "default", size = "default", ...props }, ref) {
  return <button ref={ref} className={cn(buttonClass(variant, size), className)} {...props} />;
});
