"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { Poster, Shell, meta, pct } from "@/components/ui";
import type { Film } from "@/lib/catalog";
import { becauseRows, FEELS, type FeelKey, type Filters, KINDS, type KindKey, ranked, TIMES, type TimeKey } from "@/lib/picks";
import { useScrollMemory, useSticky } from "@/lib/sticky";
import { useApp } from "@/lib/store";

export default function ExplorePage() {
  return (
    <Shell>
      <Explore />
    </Shell>
  );
}

const LISTS: Record<string, string> = { IMDB: "IMDb Top 250", SS: "Sight and Sound", AFI: "AFI 100" };

function Explore() {
  const app = useApp();
  const ctx = app.pickContext();
  // every choice here is remembered, so opening a film (or Letterboxd) and coming back lands you where you were
  const [view, setView] = useSticky<"rows" | "list">("explore:view", "rows");
  const [kind, setKind] = useSticky<KindKey | "">("explore:kind", "");
  const [feel, setFeel] = useSticky<FeelKey | "">("explore:feel", "");
  const [time, setTime] = useSticky<TimeKey>("explore:time", "any");
  const [decade, setDecade] = useSticky("explore:decade", 0);
  const [list, setList] = useSticky("explore:list", "");
  const [wl, setWl] = useSticky("explore:wl", false);
  const [mine, setMine] = useSticky("explore:mine", false);
  const [preset, setPreset] = useSticky<string | null>("explore:preset", null);
  const [limit, setLimit] = useSticky("explore:limit", 40);
  const services = app.profile?.services || [];
  const flt: Filters = { kind: kind || null, feel: feel || null, time, decade: decade || undefined, list: list || undefined, watchlistOnly: wl, servicesOnly: mine, services };
  const lists = (app.profile?.taste?.lists || {}) as Record<string, number[]>;

  const key = [kind, feel, time, decade, list, wl, mine, preset].join("|");
  const rows = useMemo(() => (ctx && view === "rows" && !preset ? becauseRows(ctx, flt) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, view, ctx?.model, ctx?.seen.size]);
  const films = useMemo(() => {
    if (!ctx || (view === "rows" && !preset)) return [];
    if (preset && lists[preset]) {
      // films that feel like your own list: closest unseen films to its members
      const score = new Map<number, number>();
      lists[preset].slice(0, 30).forEach((id) => {
        const f = ctx.cat.byId.get(id);
        if (!f) return;
        ctx.model.similar(f.idx, (g) => g.votes >= 200 && !ctx.seen.has(g.id), 25).forEach(({ film, sim }) => score.set(film.idx, (score.get(film.idx) || 0) + sim));
      });
      return [...score.entries()]
        .map(([i, s]) => ({ f: ctx.cat.films[i], s: s + ctx.model.pLike[i] }))
        .sort((a, b) => b.s - a.s)
        .slice(0, 60)
        .map((x) => x.f);
    }
    return ranked(ctx, flt, 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, view, ctx?.model, ctx?.seen.size]);

  // a new filter starts the list from the top again
  const lastKey = useRef(key);
  useEffect(() => {
    if (lastKey.current === key) return;
    lastKey.current = key;
    setLimit(40);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useScrollMemory("explore", !!ctx);

  if (!ctx) return null;
  const m = ctx.model;
  const filtered = !!(kind || feel || time !== "any" || decade || list || wl || mine);
  const decades = [2020, 2010, 2000, 1990, 1980, 1970, 1960, 1950, 1940];

  return (
    <main className="page" style={{ gap: 16 }}>
      <header className="between">
        <h1>Explore</h1>
        <div className="row" style={{ background: "var(--line)", borderRadius: 10, padding: 3, gap: 0 }}>
          {(["rows", "list"] as const).map((v) => (
            <button
              key={v}
              onClick={() => { setView(v); setPreset(null); }}
              aria-pressed={view === v && !preset}
              style={{ height: 34, padding: "0 12px", border: 0, borderRadius: 8, background: view === v && !preset ? "var(--card)" : "transparent", fontWeight: 600, fontSize: 13, cursor: "pointer", color: view === v && !preset ? "var(--ink)" : "var(--mute)" }}
            >
              {v === "rows" ? "For you" : "Full list"}
            </button>
          ))}
        </div>
      </header>

      <div className="scroller">
        {(["short", "two"] as TimeKey[]).map((k) => (
          <button key={k} className="chip sm" aria-pressed={time === k} onClick={() => setTime(time === k ? "any" : k)}>{TIMES[k].label}</button>
        ))}
        {services.length > 0 && <button className="chip sm" aria-pressed={mine} onClick={() => setMine(!mine)}>My services</button>}
        <button className="chip sm" aria-pressed={wl} onClick={() => { if (!wl) setView("list"); setWl(!wl); }}>My watchlist</button>
        {filtered && (
          <button className="clear" style={{ whiteSpace: "nowrap", padding: "0 6px" }} onClick={() => { setKind(""); setFeel(""); setTime("any"); setDecade(0); setList(""); setWl(false); setMine(false); }}>
            Clear filters
          </button>
        )}
      </div>

      {!preset && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
          <label className="field">
            <select value={kind} onChange={(e) => setKind(e.target.value as KindKey | "")} aria-label="Kind" style={{ height: 40, fontSize: 14 }}>
              <option value="">Any kind</option>
              {(Object.keys(KINDS) as KindKey[]).map((k) => <option key={k} value={k}>{KINDS[k].label}</option>)}
            </select>
          </label>
          <label className="field">
            <select value={feel} onChange={(e) => setFeel(e.target.value as FeelKey | "")} aria-label="Feel" style={{ height: 40, fontSize: 14 }}>
              <option value="">Any feel</option>
              {(Object.keys(FEELS) as FeelKey[]).map((k) => <option key={k} value={k}>{FEELS[k].label}</option>)}
            </select>
          </label>
          <label className="field">
            <select value={decade} onChange={(e) => setDecade(Number(e.target.value))} aria-label="Decade" style={{ height: 40, fontSize: 14 }}>
              <option value={0}>Decade</option>
              {decades.map((d) => <option key={d} value={d}>{d}s</option>)}
            </select>
          </label>
          <label className="field">
            <select value={list} onChange={(e) => setList(e.target.value)} aria-label="Famous list" style={{ height: 40, fontSize: 14 }}>
              <option value="">Lists</option>
              {Object.entries(LISTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
      )}

      {Object.keys(lists).length > 0 && (
        <section className="stack">
          <h2>From your Letterboxd lists</h2>
          <div className="scroller">
            {Object.keys(lists).map((name) => (
              <button key={name} className="chip sm" aria-pressed={preset === name} onClick={() => setPreset(preset === name ? null : name)} style={{ borderStyle: "dashed" }}>
                {name.replace(/-/g, " ")}
              </button>
            ))}
          </div>
        </section>
      )}

      {view === "rows" && !preset ? (
        rows.length ? (
          rows.map((r) => (
            <section key={r.anchor.id} className="stack" style={{ gap: 10 }}>
              <div className="between">
                <h3 style={{ margin: 0, fontSize: 16 }}>Because you loved {r.anchor.title}</h3>
                <Link href={`/map/${r.anchor.id}`} className="small" style={{ fontWeight: 500 }}>Map</Link>
              </div>
              <div className="scroller" style={{ gap: 12 }}>
                {r.films.map((f) => <Tile key={f.id} f={f} p={m.pLike[f.idx]} />)}
              </div>
            </section>
          ))
        ) : (
          <p className="muted">Nothing fits those filters yet. Try fewer of them.</p>
        )
      ) : (
        <>
          <p className="small muted">{preset ? `Films that feel like your “${preset.replace(/-/g, " ")}” list` : `${films.length === 300 ? "Top 300" : films.length} films · sorted by chance you'll like it`}</p>
          <div className="card list">
            {films.slice(0, limit).map((f) => <Row key={f.id} f={f} p={m.pLike[f.idx]} />)}
          </div>
          {films.length > limit && <button className="btn secondary" onClick={() => setLimit(limit + 40)}>Show more</button>}
        </>
      )}
    </main>
  );
}

function Tile({ f, p }: { f: Film; p: number }) {
  return (
    <Link href={`/film/${f.id}`} style={{ width: 104, display: "flex", flexDirection: "column", gap: 6, textDecoration: "none", color: "inherit" }}>
      <Poster film={f} w={104} h={156} />
      <span style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.25 }}>{f.title}</span>
      <span className="tiny muted">{pct(p)}</span>
    </Link>
  );
}

function Row({ f, p }: { f: Film; p: number }) {
  return (
    <Link href={`/film/${f.id}`} className="listrow">
      <Poster film={f} w={36} h={54} label={false} />
      <span className="grow stack" style={{ gap: 0 }}>
        <span style={{ fontWeight: 600 }}>{f.title}</span>
        <span className="tiny muted">{meta(f)}</span>
      </span>
      <span className="pct">{pct(p)}</span>
    </Link>
  );
}
