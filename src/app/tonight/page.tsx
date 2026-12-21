"use client";

import Link from "next/link";
import { InstallBanner } from "@/components/install";
import { useEffect, useMemo, useState } from "react";
import { Reasons } from "@/components/reasons";
import { Metascore, Poster, Shell, meta, pct } from "@/components/ui";
import type { Film } from "@/lib/catalog";
import { MOODS, type MoodKey, TIMES, type TimeKey, tonight } from "@/lib/picks";
import { useApp } from "@/lib/store";

export default function TonightPage() {
  return (
    <Shell>
      <Tonight />
    </Shell>
  );
}

function greeting() {
  const d = new Date();
  const day = d.toLocaleDateString(undefined, { weekday: "long" });
  const h = d.getHours();
  return `${day} ${h < 12 ? "morning" : h < 17 ? "afternoon" : "evening"}`;
}

function Tonight() {
  const app = useApp();
  const [mood, setMood] = useState<MoodKey | null>(null);
  const [time, setTime] = useState<TimeKey>("any");
  const [mine, setMine] = useState(false);
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const ctx = app.pickContext();
  const services = app.profile?.services || [];

  const picks = useMemo(
    () => (ctx ? tonight(ctx, { mood, time, servicesOnly: mine, services }, skip) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ctx?.model, ctx?.seen.size, mood, time, mine, services.join(), skip],
  );

  useEffect(() => {
    if (!picks || !ctx) return;
    const shown = [picks.top, picks.safe, picks.wild].filter((f): f is Film => !!f);
    app.logPicks(shown.map((f) => ({ id: f.id, p: ctx.model.pLike[f.idx], r: ctx.model.pr[f.idx] })), "tonight");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picks?.top?.id, picks?.safe?.id, picks?.wild?.id]);

  if (!ctx || !picks) return null;
  const { model } = ctx;

  return (
    <main className="page">
      <header className="between" style={{ alignItems: "flex-end" }}>
        <div>
          <p className="small muted">{greeting()}</p>
          <h1>Tonight</h1>
        </div>
        <Link href="/you" aria-label="You" style={{ width: 40, height: 40, borderRadius: "50%", background: "var(--accent-soft)", color: "var(--accent-ink)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600, textDecoration: "none" }}>
          {(app.profile?.display_name || "?").slice(0, 1).toUpperCase()}
        </Link>
      </header>

      {app.sync.gap && (
        <div className="banner">
          <span>You&apos;ve logged a lot lately. Upload a fresh export to catch up.</span>
          <Link className="btn small secondary" href="/onboarding">Upload</Link>
        </div>
      )}

      <InstallBanner />

      <section className="stack">
        <h2>I&apos;m in the mood for</h2>
        <div className="scroller">
          {(Object.keys(MOODS) as MoodKey[]).map((k) => (
            <button key={k} className="chip" aria-pressed={mood === k} onClick={() => setMood(mood === k ? null : k)}>
              {MOODS[k].label}
            </button>
          ))}
        </div>
      </section>

      <section className="stack">
        <div className="between">
          <h2>Time I have</h2>
          {services.length > 0 && (
            <button className="toggle" aria-pressed={mine} onClick={() => setMine(!mine)}>
              Only my services <i />
            </button>
          )}
        </div>
        <div className="seg">
          {(Object.keys(TIMES) as TimeKey[]).map((k) => (
            <button key={k} aria-pressed={time === k} onClick={() => setTime(k)}>
              {TIMES[k].label}
            </button>
          ))}
        </div>
      </section>

      {!picks.top ? (
        <div className="card pad stack">
          <p><b>Nothing confident enough fits all of that.</b></p>
          <p className="small muted">Try another mood, a longer time, or turn off Only my services.</p>
        </div>
      ) : (
        <>
          <Link href={`/film/${picks.top.id}`} className="card pad stack" style={{ textDecoration: "none", color: "inherit", gap: 12 }}>
            <div className="row" style={{ gap: 16, alignItems: "stretch" }}>
              <Poster film={picks.top} w={104} h={156} />
              <div className="stack" style={{ gap: 4 }}>
                <p className="tiny" style={{ fontWeight: 600, color: "var(--accent)" }}>Top pick</p>
                <h3 style={{ margin: 0, fontSize: 21, lineHeight: 1.15 }}>{picks.top.title}</h3>
                <p className="small muted">{meta(picks.top)}</p>
                <Metascore film={picks.top} />
                <p className="big" style={{ marginTop: 10 }}>{pct(model.pLike[picks.top.idx])}</p>
                <p className="small muted">chance you&apos;ll like it</p>
              </div>
            </div>
            <Reasons film={picks.top} />
          </Link>
          <div className="row" style={{ gap: 10, marginTop: -6 }}>
            <button className="btn secondary small grow" onClick={() => app.setFeedback(picks.top!.id, "seen", true)}>Seen it</button>
            <button className="btn secondary small grow" onClick={() => app.setFeedback(picks.top!.id, "not_for_me", true)}>Not for me</button>
          </div>
          <section className="stack">
            <h2>Or try</h2>
            {[["Safe bet", picks.safe], ["Wildcard", picks.wild]].map(([label, f]) =>
              f ? (
                <Link key={(f as Film).id} href={`/film/${(f as Film).id}`} className="card listrow">
                  <Poster film={f as Film} w={40} h={60} label={false} />
                  <div className="grow">
                    <p className="tiny muted">{label as string}</p>
                    <p style={{ fontWeight: 600 }}>{(f as Film).title}</p>
                    <p className="tiny muted row" style={{ gap: 8 }}>{meta(f as Film, ["year", "runtime"])} <Metascore film={f as Film} /></p>
                  </div>
                  <span className="pct" style={{ fontSize: 18, marginRight: 4 }}>{pct(model.pLike[(f as Film).idx])}</span>
                </Link>
              ) : null,
            )}
          </section>
          <button
            className="btn secondary"
            onClick={() => setSkip(new Set([...skip, ...[picks.top, picks.safe, picks.wild].filter(Boolean).map((f) => (f as Film).id)]))}
          >
            Show me three more
          </button>
        </>
      )}
    </main>
  );
}
