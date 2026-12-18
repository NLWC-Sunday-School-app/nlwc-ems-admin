/** What to tell someone when Google sign-in sends them back to the console with `?error=`. */
const MESSAGES: Record<string, string> = {
  google_cancelled: "Google sign-in was cancelled. Try again, or sign in with your email and password.",
  google_no_account: "No account uses that Google address. Sign up on the NLWC Events site first, or ask a super admin.",
  google_email_unverified: "Google hasn't verified that email address, so it can't be used here.",
  google_link_needs_password: "Your account has a password. Sign in with it once, then you can use Google next time.",
  google_link_conflict: "This email is already linked to a different Google account.",
  google_failed: "We couldn't sign you in with Google. Try again, or use your email and password.",
};

/** A message for a Google error code, or null when the value isn't one of ours (so a crafted URL shows nothing). */
export function googleErrorMessage(code: string | null | undefined): string | null {
  if (!code || !code.startsWith("google_")) return null;
  return MESSAGES[code] ?? MESSAGES.google_failed;
}

/** The API route that starts Google sign-in for the console. A full page navigation, never a fetch: the browser follows the redirects. */
export function googleStartUrl(next: string): string {
  const safe = next.startsWith("/") && !next.startsWith("//") ? next : "/";
  return `/api/v1/auth/google/start?surface=admin&next=${encodeURIComponent(safe)}`;
}

/** The current location minus the `error` parameter Google sign-in added, to go back to after signing in. */
export function nextWithoutError(pathname: string, search: string): string {
  const params = new URLSearchParams(search);
  params.delete("error");
  const rest = params.toString();
  return pathname + (rest ? `?${rest}` : "");
}
