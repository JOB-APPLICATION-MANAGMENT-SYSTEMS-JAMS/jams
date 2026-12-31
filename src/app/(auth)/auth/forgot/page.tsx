"use client";

/** Ask for a link to choose a new password. The page never says whether an address has an account, because the API does not. */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { MailCheck } from "lucide-react";
import { appFetch, APIRequestError } from "@/lib/api";
import { Button, Input, Label } from "@/components/ui/base";
import { InlineBanner } from "@/components/ui/feedback";
import { toast } from "@/hooks/use-toast";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [sentTo, setSentTo] = React.useState("");
  const [unavailable, setUnavailable] = React.useState(false);

  const ask = useMutation({
    mutationFn: () => appFetch<{ sent: boolean; reset_token?: string }>("/auth/forgot-password", { method: "POST", body: { email }, _auth: false }),
    // the page says what happened itself
    meta: { silentError: true },
    onSuccess: (data) => {
      // only a local API hands the token back; anywhere else it arrives by email
      if (data?.reset_token) return router.push(`/auth/reset?token=${encodeURIComponent(data.reset_token)}`);
      setSentTo(email);
    },
    onError: (err) => {
      if (!(err instanceof APIRequestError)) return toast("JAMS could not be reached. Try again in a moment.", "error");
      if (err.code === "SMTP_NOT_CONFIGURED") return setUnavailable(true);
      toast(err.isRateLimited ? "Too many tries. Wait a few minutes, then ask again." : err.message, "error");
    },
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Forgot your password?</h1>
        <p className="mt-1 text-sm text-muted-foreground">Enter your email and we will send you a link to choose a new one.</p>
      </div>

      {unavailable && (
        <InlineBanner tone="warn" title="Password reset is not available yet">
          JAMS cannot send email yet, so there is no safe way to get a link to you. Your account and everything in it are kept. If you are still signed in on
          another device, stay signed in there.
        </InlineBanner>
      )}
      {sentTo && (
        <InlineBanner tone="success" title="Check your email">
          If <b>{sentTo}</b> has an account, a link is on its way. It works once, for 30 minutes. It can take a minute, and sometimes lands in spam.
        </InlineBanner>
      )}

      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setSentTo("");
          setUnavailable(false);
          ask.mutate();
        }}
      >
        <div>
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        <Button type="submit" className="w-full" disabled={ask.isPending}>
          <MailCheck className="h-4 w-4" />
          {ask.isPending ? "Sending…" : sentTo ? "Send a new link" : "Send the link"}
        </Button>
      </form>

      <p className="text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link href="/auth/login" className="font-semibold text-accent hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
