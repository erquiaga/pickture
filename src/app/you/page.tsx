"use client";

import Link from "next/link";
import { InstallRow } from "@/components/install";
import { useEffect, useState } from "react";
import { Shell } from "@/components/ui";
import { DEFAULT_WORDS, useApp } from "@/lib/store";
import { supabase } from "@/lib/supabase";

export default function YouPage() {
  return (
    <Shell>
      <You />
    </Shell>
  );
}

const SERVICES = ["Netflix", "Max", "Hulu", "Prime Video", "Disney+", "Apple TV+", "Peacock", "Paramount+", "Criterion Channel", "MUBI", "Tubi", "Kanopy"];
const STEPS = ["5", "4.5", "4", "3.5", "3", "2.5", "2", "1.5", "1"];

function ago(iso: string | null | undefined) {
  if (!iso) return "never";
  const d = (Date.now() - new Date(iso).getTime()) / 86400000;
  return d < 1 ? "today" : d < 2 ? "yesterday" : `${Math.floor(d)} days ago`;
}

function You() {
  const app = useApp();
  const [panel, setPanel] = useState<null | "services" | "words" | "password">(null);
  const [services, setServices] = useState<string[]>(app.profile?.services || []);
  const [words, setWords] = useState<Record<string, string>>({ ...DEFAULT_WORDS, ...(app.profile?.rating_words || {}) });
  const [pw, setPw] = useState("");
  const [note, setNote] = useState<string | null>(null);
  // arriving from a "reset your password" email: open the password form straight away
  useEffect(() => {
    if (new URLSearchParams(location.search).get("reset") === "1") {
      setPanel("password");
      setNote("Choose a new password above.");
      history.replaceState(null, "", "/you");
      setTimeout(() => document.querySelector('input[autocomplete="new-password"]')?.scrollIntoView({ block: "center" }), 300);
    }
  }, []);
  async function save(patch: Parameters<typeof app.updateProfile>[0]) {
    try {
      await app.updateProfile(patch);
      setPanel(null);
      setNote("Saved.");
    } catch {
      setNote("Couldn't save that. Check your connection and try again.");
    }
  }
  function toggle(which: "services" | "words" | "password") {
    // closing a panel without saving throws away the edits
    setServices(app.profile?.services || []);
    setWords({ ...DEFAULT_WORDS, ...(app.profile?.rating_words || {}) });
    setNote(null);
    setPanel(panel === which ? null : which);
  }
  const m = app.model;
  const p = app.profile;
  const rated = [...app.ratings.values()].filter((r) => r.rating != null);
  const tonightDone = app.predictions.filter((x) => x.context === "tonight" && x.actual_rating != null);
  const liked = tonightDone.filter((x) => x.actual_rating! >= 3.5).length;
  const counts = new Map<number, number>();
  rated.forEach((r) => counts.set(r.rating!, (counts.get(r.rating!) || 0) + 1));
  const usual = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const dirs = m?.tokenStats("d", 3).slice(0, 3) || [];
  const genres = (m?.tokenStats("g", 10) || []).slice(0, 1);

  return (
    <main className="page" style={{ gap: 18 }}>
      <header className="row" style={{ gap: 14 }}>
        <span style={{ width: 52, height: 52, borderRadius: "50%", background: "var(--accent-soft)", color: "var(--accent-ink)", fontSize: 20, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center" }} aria-hidden="true">
          {(p?.display_name || "?").slice(0, 1).toUpperCase()}
        </span>
        <div>
          <h1 style={{ fontSize: 24 }}>{p?.display_name || "You"}</h1>
          <p className="small muted">{p?.letterboxd_username ? <a href={`https://letterboxd.com/${p.letterboxd_username}/`} target="_blank" rel="noopener" style={{ color: "var(--accent)", fontWeight: 600 }}>{p.letterboxd_username} on Letterboxd</a> : app.session?.user.email}</p>
        </div>
      </header>

      <div className="card pad between">
        <div>
          <p style={{ fontWeight: 600 }}>Ratings updated {ago(p?.last_sync_at || p?.last_upload_at)}</p>
          <p className="small muted">
            {rated.length.toLocaleString()} ratings
            {app.sync.status === "syncing" ? " · syncing…" : app.sync.status === "done" && app.sync.added ? ` · ${app.sync.added} new from Letterboxd` : app.sync.status === "failed" ? " · couldn't reach Letterboxd" : ""}
          </p>
        </div>
        <Link className="btn secondary small" href="/onboarding">Re-upload</Link>
      </div>

      <InstallRow />

      <section className="card pad row" style={{ background: "var(--accent-soft)", border: 0, gap: 16 }}>
        {tonightDone.length ? (
          <>
            <p className="big" style={{ color: "var(--accent-ink)", whiteSpace: "nowrap" }}>{liked} of {tonightDone.length}</p>
            <p className="small" style={{ color: "var(--accent-ink)" }}>Tonight picks you watched and rated 3.5 or higher</p>
          </>
        ) : (
          <p className="small" style={{ color: "var(--accent-ink)" }}>
            Your track record shows up here once you watch a Tonight pick and rate it on Letterboxd.
            {m?.accuracy ? ` On films you've already rated, Pickture lands within half a star ${Math.round(m.accuracy.withinHalf * 100)}% of the time.` : ""}
          </p>
        )}
      </section>

      {m && (
        <section className="stack">
          <h2>Your taste</h2>
          <div className="card list">
            {dirs.map((d) => (
              <div key={d.name} className="between" style={{ padding: "12px 14px" }}>
                <span>{d.name}</span>
                <span className="muted small">{d.avg.toFixed(1)} avg · {d.n} films</span>
              </div>
            ))}
            {genres.map((g) => (
              <div key={g.name} className="between" style={{ padding: "12px 14px" }}>
                <span>Strongest genre: {g.name}</span>
                <span className="muted small">{g.avg.toFixed(2)} avg · {g.n} films</span>
              </div>
            ))}
            {usual != null && (
              <div className="between" style={{ padding: "12px 14px" }}>
                <span>Your usual rating</span>
                <span className="muted small">{usual} stars · average {m.mu.toFixed(2)}</span>
              </div>
            )}
          </div>
        </section>
      )}

      <section className="stack">
        <h2>Settings</h2>
        <div className="card list">
          <SettingRow label="Streaming services" value={services.length ? `${services.length} ›` : "None set ›"} onClick={() => toggle("services")} />
          {panel === "services" && (
            <div className="stack" style={{ padding: 14 }}>
              <div className="row" style={{ flexWrap: "wrap" }}>
                {SERVICES.map((s) => (
                  <button key={s} className="chip sm" aria-pressed={services.includes(s)} onClick={() => setServices(services.includes(s) ? services.filter((x) => x !== s) : [...services, s])}>{s}</button>
                ))}
              </div>
              <button className="btn small" onClick={() => save({ services })}>Save</button>
            </div>
          )}
          <SettingRow label="Your rating words" value="Edit ›" onClick={() => toggle("words")} />
          {panel === "words" && (
            <div className="stack" style={{ padding: 14 }}>
              <p className="small muted">What each rating means to you. Pickture uses these words when it predicts.</p>
              {STEPS.map((k) => (
                <label key={k} className="row" style={{ gap: 12 }}>
                  <span style={{ width: 32, fontWeight: 600 }}>{k}</span>
                  <input value={words[k] || ""} onChange={(e) => setWords({ ...words, [k]: e.target.value.slice(0, 40) })} style={{ flex: 1, height: 40, borderRadius: 10, border: "1px solid var(--line-strong)", padding: "0 12px", font: "16px var(--font)" }} />
                </label>
              ))}
              <button className="btn small" onClick={() => save({ rating_words: words })}>Save</button>
            </div>
          )}
          <SettingRow label="Change password" value="›" onClick={() => toggle("password")} />
          {panel === "password" && (
            <form
              className="stack"
              style={{ padding: 14 }}
              onSubmit={async (e) => {
                e.preventDefault();
                const { error } = await supabase().auth.updateUser({ password: pw });
                setNote(error ? (error.message.includes("different from the old") ? "That's your current password. Pick a new one." : error.message) : "Password changed.");
                if (!error) { setPw(""); setPanel(null); }
              }}
            >
              <input type="password" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password, 8+ characters" autoComplete="new-password" style={{ height: 44, borderRadius: 10, border: "1px solid var(--line-strong)", padding: "0 12px", font: "16px var(--font)" }} />
              <button className="btn small">Save password</button>
            </form>
          )}
        </div>
        {note && <p className="small muted">{note}</p>}
      </section>

      <button onClick={() => app.signOut()} style={{ background: "none", border: 0, color: "var(--mute)", fontSize: 14, fontWeight: 500, cursor: "pointer", padding: 8 }}>
        Log out
      </button>

      <p className="tiny muted" style={{ textAlign: "center" }}>
        Film data from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming availability by JustWatch, via TMDB. Not affiliated with Letterboxd. Catalog updated {app.catalog?.built}.
      </p>
    </main>
  );
}

function SettingRow({ label, value, onClick }: { label: string; value: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="between" style={{ width: "100%", padding: 14, background: "none", border: 0, fontSize: 15, cursor: "pointer", textAlign: "left" }}>
      <span>{label}</span>
      <span className="muted">{value}</span>
    </button>
  );
}
