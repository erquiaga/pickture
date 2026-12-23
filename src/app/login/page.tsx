"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useApp } from "@/lib/store";
import { supabase } from "@/lib/supabase";

function LoginForm() {
  const params = useSearchParams();
  const router = useRouter();
  const { session } = useApp();
  const [mode, setMode] = useState<"login" | "signup">(params.get("mode") === "signup" ? "signup" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  // only ever send people to a page inside Pickture
  const raw = params.get("next") || "";
  const next = raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\") && !raw.startsWith("/login") ? raw : "/tonight";
  useEffect(() => {
    try {
      if (next !== "/tonight") sessionStorage.setItem("pickture-after", next);
    } catch {
      /* private mode */
    }
  }, [next]);

  useEffect(() => {
    if (session) router.replace(next);
  }, [session, next, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const sb = supabase();
    if (mode === "signup") {
      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: { data: { full_name: name.trim() || undefined }, emailRedirectTo: `${location.origin}/onboarding` },
      });
      if (error) setMsg({ kind: "error", text: error.message });
      else if (!data.session) setMsg({ kind: "info", text: `Check ${email} for a link to confirm your account, then come back and log in.` });
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) setMsg({ kind: "error", text: error.message === "Invalid login credentials" ? "That email and password don't match." : error.message });
    }
    setBusy(false);
  }

  async function google() {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/login${next !== "/tonight" ? `?next=${encodeURIComponent(next)}` : ""}` },
    });
    if (error) {
      setMsg({ kind: "error", text: error.message.includes("not enabled") ? "Google sign-in isn't switched on yet." : error.message });
      setBusy(false);
    }
  }

  async function reset() {
    if (!email) {
      setMsg({ kind: "error", text: "Type your email above first." });
      return;
    }
    const { error } = await supabase().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/you?reset=1` });
    setMsg(error ? { kind: "error", text: error.message } : { kind: "info", text: `If ${email} has an account, a reset link is on its way.` });
  }

  return (
    <main className="page plain" style={{ paddingTop: 72, gap: 32 }}>
      <div className="stack" style={{ gap: 10 }}>
        <Link href="/" style={{ textDecoration: "none", color: "inherit" }}>
          <h1 style={{ fontSize: 36 }}>Pickture</h1>
        </Link>
        <p className="muted" style={{ fontSize: 17 }}>{mode === "signup" ? "Make an account to save your taste." : "Welcome back."}</p>
      </div>
      <div className="stack" style={{ gap: 14 }}>
        <button type="button" className="btn secondary" onClick={google} disabled={busy} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z" />
            <path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z" />
            <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
          </svg>
          Continue with Google
        </button>
        <p className="small muted" style={{ textAlign: "center" }}>or use email</p>
      </div>
      <form className="stack" style={{ gap: 14 }} onSubmit={submit}>
        {mode === "signup" && (
          <label className="field">
            First name
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" placeholder="What friends call you" />
          </label>
        )}
        <label className="field">
          Email
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" />
        </label>
        <label className="field">
          Password
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            placeholder={mode === "signup" ? "At least 8 characters" : ""}
          />
        </label>
        {mode === "login" && (
          <button type="button" onClick={reset} className="small" style={{ alignSelf: "flex-end", background: "none", border: 0, color: "var(--accent)", fontWeight: 500, cursor: "pointer" }}>
            Forgot password?
          </button>
        )}
        {msg && <p className={msg.kind === "error" ? "error" : "banner"}>{msg.text}</p>}
        <button className="btn" disabled={busy}>{busy ? "One moment…" : mode === "signup" ? "Create account" : "Log in"}</button>
      </form>
      <p className="small muted" style={{ textAlign: "center" }}>
        {mode === "signup" ? "Already have an account? " : "New here? "}
        <button
          onClick={() => {
            setMode(mode === "signup" ? "login" : "signup");
            setMsg(null);
          }}
          style={{ background: "none", border: 0, color: "var(--accent)", fontWeight: 600, cursor: "pointer", padding: 0 }}
        >
          {mode === "signup" ? "Log in" : "Create an account"}
        </button>
      </p>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
