"use client";

/**
 * Choose a new password: the reset email links to `${WEB_ORIGIN}/auth/reset?token=…`.
 * Opening the link changes nothing, since mail scanners open links too; the token is
 * used up when the form is sent.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { appFetch, APIRequestError } from "@/lib/api";
import { clearSession } from "@/lib/api/session";
import { Button, Label, PasswordInput } from "@/components/ui/base";
import { InlineBanner } from "@/components/ui/feedback";
import { toast } from "@/hooks/use-toast";

export default function ResetPasswordPage() {
  return (
    <React.Suspense fallback={null}>
      <ResetPasswordInner />
    </React.Suspense>
  );
}

function ResetPasswordInner() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [form, setForm] = React.useState({ password: "", confirm: "" });
  const [expired, setExpired] = React.useState(false);

  const reset = useMutation({
    mutationFn: () => appFetch("/auth/reset-password", { method: "POST", body: { token, password: form.password }, _auth: false }),
    // the page says what happened itself
    meta: { silentError: true },
    onSuccess: async () => {
      // the change ended every session; with this browser's old one left, the sign-in page would send them away
      await clearSession().catch(() => {});
      toast("Password changed. Sign in with the new one.", "success");
      router.replace("/auth/login");
    },
    onError: (err) => {
      if (!(err instanceof APIRequestError)) return toast("JAMS could not be reached. Try again in a moment.", "error");
      if (err.code === "LINK_EXPIRED") return setExpired(true);
      toast(err.isRateLimited ? "Too many tries. Wait a few minutes, then try again." : (Object.values(err.fieldErrors)[0] ?? err.message), "error");
    },
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Choose a new password</h1>
        <p className="mt-1 text-sm text-muted-foreground">This signs you out everywhere else.</p>
      </div>

      {!token || expired ? (
        <InlineBanner tone="danger" title={token ? "This link no longer works" : "This link is incomplete"}>
          <p>
            {token ? "Links work once, for 30 minutes, and only the newest one counts." : "Open the link exactly as it arrived in your email."}{" "}
            <Link href="/auth/forgot" className="font-semibold text-accent underline">
              Get a new link
            </Link>
          </p>
        </InlineBanner>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (form.password !== form.confirm) return toast("Passwords don’t match", "error");
            reset.mutate();
          }}
        >
          <div>
            <Label htmlFor="password">New password</Label>
            <PasswordInput id="password" autoComplete="new-password" required minLength={8} maxLength={200} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="confirm">Confirm new password</Label>
            <PasswordInput id="confirm" autoComplete="new-password" required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
          </div>
          <Button type="submit" className="w-full" disabled={reset.isPending}>
            <KeyRound className="h-4 w-4" />
            {reset.isPending ? "Saving…" : "Save new password"}
          </Button>
        </form>
      )}

      <p className="text-sm text-muted-foreground">
        <Link href="/auth/login" className="font-semibold text-accent hover:underline">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
