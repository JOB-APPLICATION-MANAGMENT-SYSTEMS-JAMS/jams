"use client";

import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <h1 className="text-2xl font-extrabold tracking-[-0.02em]">This page does not exist</h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">The link may be old, or the posting may have been taken down.</p>
      <nav className="mt-6 flex flex-wrap justify-center gap-2">
        <Link href="/discover" className={buttonClass()}>
          Go to Discover
        </Link>
        <Link href="/tracker" className={buttonClass("outline")}>
          Open your tracker
        </Link>
      </nav>
    </main>
  );
}
