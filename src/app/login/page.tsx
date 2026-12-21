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
  const next = params.get("next") || "/tonight";
  useEffect(() => {
    try {
      if (next !== "/tonight") sessionStorage.setItem("pickture-after", next);
    } catch {
      /* private mode */
    }
  }, [next]);

  useEffect(() => {
    if (session) router.replace(next.startsWith("/") ? next : "/tonight");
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
