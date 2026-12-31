import { getQueryClient } from "@/lib/queries";
import { forgetSaved } from "@/lib/saved";

/**
 * Browser session helpers (§38.1): tokens from a login/signup response go straight into
 * the cookie jar via POST /api/session - app JS never keeps them. One implementation for
 * every page so the cookie contract (names, role flag, method) cannot drift between
 * login, signup, the rail's sign-out and Settings.
 */

export type SessionTokens = {
  access_token?: string;
  refresh_token?: string;
  role?: string;
};

/** What POST /auth/login and /auth/register return (§4.1). */
export type AuthSessionResponse = {
  /** missing after sign-up on a deployment that confirms addresses by email first */
  access_token?: string;
  refresh_token?: string;
  token_type?: string;
  /** local mode only: lets the client verify the fresh account without an inbox */
  verification_token?: string;
  requires_verification?: boolean;
  user?: { id: string; email: string; verified: boolean };
};

export async function setSession(tokens: SessionTokens): Promise<void> {
  // whatever is on this device or in memory may belong to the previous account
  getQueryClient().clear();
  await forgetSaved();
  const res = await fetch("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...tokens, role: tokens.role ?? "owner" }),
  });
  if (!res.ok) throw new Error("You could not be signed in. Try again in a moment.");
}

export async function clearSession(): Promise<void> {
  // the cookies go first: anything still loading after that is refused, not stored
  try {
    const res = await fetch("/api/session", { method: "DELETE" });
    if (!res.ok) throw new Error("You are still signed in. Try again in a moment.");
  } finally {
    await forgetSaved();
  }
  getQueryClient().clear();
}
