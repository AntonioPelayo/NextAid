"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { authClient } from "@/lib/authClient";
import { MIN_PASSWORD_LENGTH } from "@/lib/authRules";

type Mode = "sign-in" | "sign-up" | "forgot" | "reset";

const TEXT: Record<Mode, { title: string; submit: string }> = {
  "sign-in": { title: "Sign in", submit: "Sign in" },
  "sign-up": { title: "Create your account", submit: "Create account" },
  forgot: { title: "Reset your password", submit: "Email me a link" },
  reset: { title: "Choose a new password", submit: "Save password" },
};

/** Error codes that arrive in the URL, from Google or an emailed link. */
const URL_ERRORS: Record<string, string> = {
  not_invited: "NextAid is invite-only for now, and this email isn't on the list.",
  account_not_linked: "You already have an account with this email. Sign in with your password.",
  token_expired: "That link has expired. Sign in and we'll email you a new one.",
  invalid_token: "That link has expired or was already used.",
};

const inputClass = "mt-1 w-full rounded-md border border-black/15 bg-white px-3 py-2 text-sm";

export default function AuthForm({
  mode,
  next,
  googleEnabled = false,
  emailEnabled = true,
  inviteOnly = false,
  urlError,
  token,
}: {
  mode: Mode;
  /** Path to open once signed in. */
  next: string;
  googleEnabled?: boolean;
  emailEnabled?: boolean;
  inviteOnly?: boolean;
  urlError?: string;
  /** From the emailed link, when choosing a new password. */
  token?: string;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(
    urlError ? URL_ERRORS[urlError.toLowerCase()] ?? "That didn't work. Try again." : null
  );
  const [done, setDone] = useState<ReactNode>(null);
  const isNewPassword = mode === "sign-up" || mode === "reset";
  const link = (path: string) => (next === "/workouts" ? path : `${path}?next=${encodeURIComponent(next)}`);

  async function submit() {
    if (mode === "sign-in") {
      const { error } = await authClient.signIn.email({ email, password, callbackURL: next });
      if (error?.code === "EMAIL_NOT_VERIFIED") {
        setDone(<>Confirm your email first. We just sent a new link to {email}.</>);
      } else if (error) return error;
      else window.location.assign(next); // a full load, so nothing from a previous account stays cached
    } else if (mode === "sign-up") {
      const { error } = await authClient.signUp.email({ name: name.trim(), email, password, callbackURL: next });
      if (error) return error;
      // The server answers the same when the address has an account or wasn't invited, so
      // nobody can probe for either. Cover both here.
      setDone(
        <>
          Check {email} for a link to confirm it. Nothing there? You may already have an account
          {inviteOnly && ", or this isn't the email you were invited with"}.
        </>
      );
    } else if (mode === "forgot") {
      const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
      if (error) return error;
      setDone(<>If {email} has an account, a link to reset its password is on its way.</>);
    } else {
      const { error } = await authClient.resetPassword({ newPassword: password, token });
      if (error) return error;
      setDone(
        <>
          Password saved.{" "}
          <Link href="/sign-in" className="underline">
            Sign in
          </Link>
        </>
      );
    }
    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const failure = await submit();
      if (failure) {
        setError(
          failure.status === 429
            ? "Too many tries. Wait a minute and try again."
            : failure.message || "That didn't work. Try again."
        );
      }
    } catch {
      setError("Couldn't reach the server. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function withGoogle() {
    setError(null);
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL: next,
      errorCallbackURL: "/sign-in",
    });
    if (error) setError(error.message || "Google sign-in didn't work. Try again.");
  }

  return (
    <div className="mx-auto mt-8 w-full max-w-sm rounded-xl border border-black/10 bg-white p-6">
      <h1 className="text-2xl font-semibold tracking-tight">{TEXT[mode].title}</h1>
      {mode === "sign-up" && inviteOnly && (
        <p className="mt-2 text-sm text-black/60">
          NextAid is invite-only for now. Use the email you were invited with.
        </p>
      )}

      {done ? (
        <p role="status" className="mt-4 text-sm text-black/70">
          {done}
        </p>
      ) : (
        <>
          {googleEnabled && (
            <>
              <button
                type="button"
                onClick={withGoogle}
                className="mt-5 w-full rounded-md border border-black/15 px-4 py-2 text-sm font-medium hover:bg-black/5"
              >
                Continue with Google
              </button>
              {emailEnabled && <p className="mt-4 text-center text-xs text-black/50">or use your email</p>}
            </>
          )}
          {!emailEnabled && !googleEnabled && (
            <p className="mt-4 text-sm text-black/70">Signing in isn&apos;t set up on this server yet. See .env.example.</p>
          )}
          {!emailEnabled && error && (
            <p role="alert" className="mt-4 text-sm text-red-600">
              {error}
            </p>
          )}
          {emailEnabled && <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
            {mode === "sign-up" && (
              <label className="text-sm font-medium">
                Name
                <input
                  required
                  maxLength={100}
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                />
              </label>
            )}
            {mode !== "reset" && (
              <label className="text-sm font-medium">
                Email
                <input
                  required
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                />
              </label>
            )}
            {mode !== "forgot" && (
              <label className="text-sm font-medium">
                {mode === "reset" ? "New password" : "Password"}
                <input
                  required
                  type="password"
                  minLength={isNewPassword ? MIN_PASSWORD_LENGTH : undefined}
                  maxLength={128}
                  autoComplete={isNewPassword ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
                {isNewPassword && (
                  <span className="mt-1 block text-xs font-normal text-black/55">
                    At least {MIN_PASSWORD_LENGTH} characters
                  </span>
                )}
              </label>
            )}
            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-forest-700 px-4 py-2 text-sm font-medium text-white hover:bg-forest-800 disabled:opacity-50"
            >
              {submitting ? "One moment…" : TEXT[mode].submit}
            </button>
          </form>}
        </>
      )}

      <div className="mt-5 flex flex-wrap justify-between gap-2 text-sm text-forest-700">
        {mode === "sign-in" ? (
          <>
            <Link href={link("/sign-up")} className="underline">
              Create an account
            </Link>
            {emailEnabled && (
              <Link href="/forgot-password" className="underline">
                Forgot password?
              </Link>
            )}
          </>
        ) : (
          <Link href={link("/sign-in")} className="underline">
            Back to sign in
          </Link>
        )}
      </div>
    </div>
  );
}
