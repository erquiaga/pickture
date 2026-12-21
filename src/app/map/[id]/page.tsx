"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Poster, Shell, pct } from "@/components/ui";
import type { Film } from "@/lib/catalog";
import { passes } from "@/lib/picks";
import { useApp } from "@/lib/store";

export default function MapPage() {
  return (
    <Shell>
      <FocusMap />
    </Shell>
  );
}

type Lean = "funnier" | "shorter" | "older" | null;

function FocusMap() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const app = useApp();
  const [lean, setLean] = useState<Lean>(null);
  const [sel, setSel] = useState<number | null>(null);
  const center = app.catalog?.byId.get(Number(id));
  const ctx = app.pickContext();

  const near = useMemo(() => {
    if (!center || !ctx) return [];
    const m = ctx.model;
    const leanOk = (f: Film) =>
      lean === "funnier" ? f.genres.includes("Comedy") : lean === "shorter" ? !!f.runtime && f.runtime <= 105 : lean === "older" ? f.year < 1985 : true;
    return m
      .similar(center.idx, (f) => f.votes >= 150 && passes(f, ctx, {}) && leanOk(f), 30)
      .map((x) => ({ ...x, s: x.sim + 0.35 * m.pLike[x.film.idx] }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center, ctx?.model, ctx?.seen.size, lean]);

  if (!center || !ctx) return <main className="page"><p>That film isn&apos;t in Pickture&apos;s catalog.</p></main>;
  const m = ctx.model;
  const chosen = near.find((n) => n.film.id === sel) || near[0];
  const maxSim = Math.max(...near.map((n) => n.sim), 0.01);
  const mine = app.ratings.get(center.id);

  // place the six around the centre: closer means more alike
  const pos = near.map((n, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(near.length, 1);
    const r = 26 + 16 * (1 - n.sim / maxSim);
    return { x: 50 + r * Math.cos(a) * 1.05, y: 47 + r * Math.sin(a) * 0.92 };
  });

  return (
    <main className="page" style={{ gap: 14 }}>
      <div className="row" style={{ gap: 4, marginLeft: -12 }}>
        <button onClick={() => router.back()} aria-label="Back" style={{ width: 44, height: 44, background: "none", border: 0, cursor: "pointer" }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <div>
          <h1 style={{ fontSize: 22 }}>More like {center.title}</h1>
          <p className="small muted">Closer means more alike. Tap one to recenter.</p>
        </div>
      </div>

      <div className="scroller" style={{ alignItems: "center" }}>
        <span className="small muted">Lean toward</span>
        {(["funnier", "shorter", "older"] as const).map((l) => (
          <button key={l} className="chip sm" aria-pressed={lean === l} onClick={() => setLean(lean === l ? null : l)}>
            {l[0].toUpperCase() + l.slice(1)}
          </button>
        ))}
      </div>

      <div className="card map">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {pos.map((p, i) => (
            <line key={i} x1="50" y1="47" x2={p.x} y2={p.y} stroke={near[i] === chosen ? "var(--accent)" : "#c9c4b8"} strokeWidth={near[i] === chosen ? 0.7 : 0.4} vectorEffect="non-scaling-stroke" style={{ strokeWidth: near[i] === chosen ? 2.5 : 1.5 }} />
          ))}
        </svg>
        <div className="node" style={{ left: "50%", top: "47%", width: 120 }}>
          <Poster film={center} w={64} h={96} />
          <span className="lbl" style={{ fontWeight: 700 }}>{center.title}</span>
          <span className="tiny muted">{mine?.rating != null ? `You: ${mine.rating}` : pct(m.pLike[center.idx])}</span>
        </div>
        {near.map((n, i) => (
          <button
            key={n.film.id}
            className="node"
            style={{ left: `${pos[i].x}%`, top: `${pos[i].y}%` }}
            aria-pressed={n === chosen}
            onClick={() => (n === chosen ? router.push(`/map/${n.film.id}`) : setSel(n.film.id))}
          >
            <Poster film={n.film} w={44} h={66} label={false} />
            <span className="lbl">{n.film.title.length > 22 ? n.film.title.slice(0, 21) + "…" : n.film.title}</span>
            <span className="tiny muted">{pct(m.pLike[n.film.idx])}</span>
          </button>
        ))}
        {!near.length && <p className="center small muted">Nothing unseen is close enough with that lean.</p>}
      </div>

      {chosen && (
        <div className="card pad stack" style={{ gap: 6 }}>
          <div className="between">
            <b>{chosen.film.title}</b>
            <span className="pct">{pct(m.pLike[chosen.film.idx])}</span>
          </div>
          <p className="small muted">{[chosen.film.year, chosen.film.directors[0], chosen.film.runtime ? `${chosen.film.runtime} min` : null].filter(Boolean).join(" · ")}</p>
          <div className="row" style={{ gap: 16 }}>
            <Link href={`/film/${chosen.film.id}`} className="small" style={{ fontWeight: 600 }}>Open film ›</Link>
            <Link href={`/map/${chosen.film.id}`} className="small" style={{ fontWeight: 600 }}>Recenter here</Link>
          </div>
        </div>
      )}
    </main>
  );
}
