"use client";

/** Login (§40.2), rich-403 branches (verify / suspended), redirect param preserved (§4.2). */
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { LogIn, MailCheck } from "lucide-react";
import { appFetch, APIRequestError } from "@/lib/api";
import { setSession, type AuthSessionResponse } from "@/lib/api/session";
import { Button, Input, Label, PasswordInput } from "@/components/ui/base";
import { InlineBanner } from "@/components/ui/feedback";
import { samePath } from "@/lib/same-site";
import { toast } from "@/hooks/use-toast";

export default function LoginPage() {
  return (
    <React.Suspense fallback={null}>
      <LoginPageInner />
    </React.Suspense>
  );
}

function LoginPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const redirect = samePath(params.get("redirect"));
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [needsVerify, setNeedsVerify] = React.useState(params.get("check") === "email");
  const [suspended, setSuspended] = React.useState(false);

  const login = useMutation({
    mutationFn: () => appFetch<AuthSessionResponse>("/auth/login", { method: "POST", body: { email, password }, _auth: false }),
    // the page renders its own banners (verify / suspended) and its own toast - stay quiet centrally
    meta: { silentError: true },
    onSuccess: async (data) => {
      await setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
      router.replace(redirect);
      router.refresh();
    },
    onError: (err) => {
      if (err instanceof APIRequestError) {
        if (err.code === "REQUIRES_VERIFICATION") return setNeedsVerify(true);
        if (err.code === "SUSPENDED") return setSuspended(true);
        return toast(err.message, "error");
      }
      toast("JAMS could not be reached. Try again in a moment.", "error");
    },
  });

  const resend = useMutation({
    mutationFn: async () => {
      const data = await appFetch<{ sent: boolean; verification_token?: string }>("/auth/resend-verification", { method: "POST", body: { email }, _auth: false });
      // only a local API hands the token back; anywhere else it arrives by email
      if (data?.verification_token) await appFetch("/auth/verify-email", { method: "POST", body: { token: data.verification_token }, _auth: false });
      return !!data?.verification_token;
    },
    meta: { silentError: true },
    onSuccess: (verified) => {
      if (verified) setNeedsVerify(false);
      toast(verified ? "Email confirmed, sign in now" : "A new link is on its way", "success");
    },
    onError: (err) => toast(err instanceof APIRequestError ? err.message : "The link was not sent. Try again in a moment.", "error"),
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Welcome back</h1>
        <p className="mt-1 text-sm text-muted-foreground">Sign in to your job application management system.</p>
      </div>

      {needsVerify && (
        <InlineBanner tone="warn" title="Confirm your email first">
          <p>Open the link we sent{email ? <> to <b>{email}</b></> : " you"}, then sign in here. It can take a minute, and sometimes lands in spam.</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => resend.mutate()} disabled={!email || resend.isPending}>
            <MailCheck className="h-4 w-4" /> {resend.isPending ? "Sending…" : "Send a new link"}
          </Button>
        </InlineBanner>
      )}
      {suspended && (
        <InlineBanner tone="danger" title="Account suspended">
          This account cannot be used right now. Contact support if you think this is a mistake.
        </InlineBanner>
      )}

      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          login.mutate();
        }}
      >
        <div>
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        <div>
          <Label htmlFor="password">Password</Label>
          <PasswordInput id="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
          <Link href="/auth/forgot" className="mt-2 block w-fit text-xs font-semibold text-accent hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" className="w-full" disabled={login.isPending}>
          <LogIn className="h-4 w-4" />
          {login.isPending ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      <p className="text-sm text-muted-foreground">
        No account?{" "}
        <Link href="/auth/signup" className="font-semibold text-accent hover:underline">
          Create one
        </Link>
      </p>
    </div>
  );
}
