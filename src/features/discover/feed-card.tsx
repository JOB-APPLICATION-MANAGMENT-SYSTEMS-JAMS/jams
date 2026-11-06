"use client";

/**
 * A feed post, in the four shapes the reference defines: an urgent problem with
 * a photo grid, an open role from a verified company, finished work with a video,
 * and a written testimonial with two photos.
 */
import * as React from "react";
import Link from "next/link";
import { Bookmark, Heart, ImageIcon, MessageCircle, Play, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FeedPost } from "./feed-data";

const AVATAR_TONES = {
  orange: "bg-[#FFE9D8] text-[#C25E12]",
  sand: "bg-[#FBF0E3] text-[#A56A31]",
  green: "bg-[#E9F7EF] text-[#237A4A]",
  slate: "bg-[#E9EEF2] text-[#4A5866]",
} as const;

const STATUS_TONES = {
  urgent: "bg-[#FFF4E8] text-[#C2711F]",
  open: "bg-[#FFF1E6] text-[#C25E12]",
} as const;

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function ImageTile({ className }: { className?: string }) {
  return (
    <div className={cn("grid place-items-center overflow-hidden rounded-[10px] bg-[#EDF1F4]", className)}>
      <ImageIcon className="h-6 w-6 text-[#A3AFBB]" strokeWidth={1.5} />
    </div>
  );
}

function VideoTile() {
  return (
    <div className="relative mt-3 aspect-[1.92] overflow-hidden rounded-[10px] bg-[#2A3036]">
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(120%_100%_at_50%_0%,#495159_0%,#2E343A_45%,#1B1F23_100%)]" />
      <span className="absolute left-1/2 top-1/2 grid h-[52px] w-[52px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-[#2F3943] shadow-[0_8px_24px_-10px_rgb(0_0_0/0.5)] transition-transform duration-300 hover:scale-105">
        <Play className="ml-0.5 h-5 w-5 fill-current" strokeWidth={0} />
      </span>
    </div>
  );
}

function Media({ post }: { post: FeedPost }) {
  if (!post.media) return null;
  if (post.media.kind === "video") return <VideoTile />;
  if (post.media.count === 2) {
    return (
      <div className="mt-3 grid grid-cols-2 gap-2">
        <ImageTile className="aspect-[1.08]" />
        <ImageTile className="aspect-[1.08]" />
      </div>
    );
  }
  return (
    <div className="mt-3 grid grid-cols-[1.55fr_1fr] gap-2">
      <ImageTile className="aspect-[1.22]" />
      <div className="grid gap-2">
        <ImageTile />
        <div className="grid place-items-center rounded-[10px] bg-[#4B4B4B]">
          <span className="flex items-center gap-1.5 text-white">
            <ImageIcon className="h-4 w-4 opacity-80" strokeWidth={1.6} />
            <span className="text-[15px] font-semibold leading-none">+{Math.max(0, post.media.count - 1)}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

export function FeedCard({ post }: { post: FeedPost }) {
  const [liked, setLiked] = React.useState(true);
  const [saved, setSaved] = React.useState(!!post.saved);
  const likeCount = post.likes + (liked ? 0 : -1);

  const roleBadge = post.authorRole === "Verified Company" || post.authorRole === "Verified";
  const inlineRole = post.authorRole && !roleBadge;

  return (
    <article className="rounded-2xl border border-border bg-card p-4 shadow-[0_1px_2px_rgb(16_24_40/0.04)] sm:p-[18px]">
      <header className="flex items-start gap-3">
        <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full text-[11.5px] font-bold", AVATAR_TONES[post.avatarTone])}>
          {initials(post.author)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <p className="text-[13.5px] font-bold leading-tight">{post.author}</p>
            {inlineRole && <p className="text-[12.5px] font-semibold leading-tight text-muted-foreground">· {post.authorRole}</p>}
            {roleBadge && (
              <span className="rounded-full border border-[#C9EBD8] bg-[#F0FAF4] px-2 py-[3px] text-[9.5px] font-semibold text-[#237A4A]">
                {post.authorRole}
              </span>
            )}
          </div>
          <p className="mt-[3px] text-[11px] text-muted-foreground">{post.meta}</p>
        </div>
        {post.status && (
          <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold", STATUS_TONES[post.status.tone])}>{post.status.label}</span>
        )}
      </header>

      <h2 className="mt-3 text-[17px] font-bold leading-[1.3] tracking-[-0.015em] sm:text-[18px]">{post.title}</h2>
      <p className="mt-1.5 text-[12.5px] leading-[1.55] text-muted-foreground sm:text-[13px]">{post.body}</p>

      <Media post={post} />

      <div className="mt-3 flex flex-wrap gap-1.5">
        {post.tags.map((tag) => (
          <span key={tag} className="rounded-full border border-border px-2.5 py-[5px] text-[10.5px] font-medium text-[#5C6975]">
            {tag}
          </span>
        ))}
      </div>

      <div className="mt-3.5 flex items-center gap-4">
        <button
          type="button"
          onClick={() => setLiked((v) => !v)}
          aria-pressed={liked}
          aria-label={`Like, ${likeCount} likes`}
          className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#5C6975] transition-colors hover:text-foreground"
        >
          <Heart className={cn("h-[15px] w-[15px]", liked ? "fill-[#E5484D] text-[#E5484D]" : "text-[#8C98A4]")} strokeWidth={1.8} />
          {likeCount}
        </button>
        <button type="button" aria-label={`${post.comments} comments`} className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#5C6975] transition-colors hover:text-foreground">
          <MessageCircle className="h-[15px] w-[15px]" strokeWidth={1.8} />
          {post.comments}
        </button>
        <button type="button" aria-label={`${post.shares} shares`} className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#5C6975] transition-colors hover:text-foreground">
          <Send className="h-[14px] w-[14px]" strokeWidth={1.8} />
          {post.shares}
        </button>

        <button
          type="button"
          onClick={() => setSaved((v) => !v)}
          aria-pressed={saved}
          aria-label={saved ? "Remove bookmark" : "Bookmark"}
          className="ml-auto grid h-7 w-7 place-items-center rounded-md text-[#8C98A4] transition-colors hover:bg-muted hover:text-foreground"
        >
          <Bookmark className={cn("h-[16px] w-[16px]", saved && "fill-[#F5B416] text-[#F5B416]")} strokeWidth={1.8} />
        </button>

        <Link
          href={post.cta.href}
          className={cn(
            "inline-flex h-8 items-center justify-center rounded-full px-4 text-[11.5px] font-semibold transition-all",
            post.cta.variant === "primary"
              ? "bg-primary text-white shadow-[0_5px_14px_-9px_rgba(255,122,24,0.9)] hover:brightness-[0.97]"
              : "border border-[#DCE2E8] bg-white text-foreground hover:bg-muted"
          )}
        >
          {post.cta.label}
        </Link>
      </div>
    </article>
  );
}
