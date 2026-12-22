"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm text-zinc-800 placeholder:text-zinc-400 transition-colors focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:text-zinc-100";

export default function AuthorPage() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => setSignedIn(!!data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, session) =>
      setSignedIn(!!session),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  const signIn = async () => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (error) setError("Wrong email or password.");
    else setPassword("");
  };

  return (
    <div className="mx-auto mt-32 w-full max-w-xs px-4">
      <span className="text-xs font-medium tracking-wider text-zinc-400">
        /author
      </span>

      {signedIn === null ? null : signedIn ? (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            You&apos;re signed in. Comments you post are marked as the author.
          </p>
          <div className="flex items-center gap-4 text-xs font-medium">
            <button
              type="button"
              onClick={() => supabase.auth.signOut()}
              className="cursor-pointer text-zinc-500 transition-colors hover:text-zinc-800 dark:hover:text-zinc-100"
            >
              Sign out
            </button>
            <Link
              href="/"
              className="text-zinc-500 transition-colors hover:text-zinc-800 dark:hover:text-zinc-100"
            >
              Home
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            aria-label="Email"
            autoComplete="email"
            className={inputClass}
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") signIn();
            }}
            placeholder="Password"
            aria-label="Password"
            autoComplete="current-password"
            className={inputClass}
          />
          {error && (
            <p role="alert" className="text-xs text-red-500">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={signIn}
            disabled={busy || !email || !password}
            className="cursor-pointer rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </div>
      )}
    </div>
  );
}