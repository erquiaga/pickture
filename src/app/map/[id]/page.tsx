"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Poster, Shell, pct } from "@/components/ui";
import type { Film } from "@/lib/catalog";
import { FEELS, type FeelKey, feelBar, feelFit, passes } from "@/lib/picks";
import { useBack, useSticky } from "@/lib/sticky";
import { useApp } from "@/lib/store";

export default function MapPage() {
  return (
    <Shell>
      <FocusMap />
    </Shell>
  );
}

type Lean = FeelKey | "shorter" | "older" | "newer" | null;
const LEANS: [Exclude<Lean, null>, string][] = [
  ...(Object.keys(FEELS) as FeelKey[]).map((k): [FeelKey, string] => [k, FEELS[k].label]),
  ["shorter", "Shorter"],
  ["older", "Older"],
  ["newer", "Newer"],
];

function FocusMap() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const app = useApp();
  const [lean, setLean] = useSticky<Lean>("map:lean", null);
  const back = useBack("/explore");
  const [sel, setSel] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
    // the box only exists once the catalog and model are ready
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!app.catalog, !!app.model]);
  const center = app.catalog?.byId.get(Number(id));
  const ctx = app.pickContext();

  const near = useMemo(() => {
    if (!center || !ctx) return [];
    const m = ctx.model;
    // leans are relative to the film in the middle: shorter than it, older than it, darker than most films…
    const isFeel = (l: Lean): l is FeelKey => !!l && l in FEELS;
    const bar = isFeel(lean) ? feelBar(ctx.cat, lean, null) : 0;
    const pick = (strict: boolean) => {
      const leanOk = (f: Film) =>
        lean === "shorter" ? !!f.runtime && !!center.runtime && f.runtime <= center.runtime - 10
        : lean === "older" ? f.year <= center.year - 5
        : lean === "newer" ? f.year >= center.year + 5
        : isFeel(lean) ? feelFit(f, lean) >= (strict ? bar : 0.01)
        : true;
      return m
        .similar(center.idx, (f) => f.votes >= 150 && passes(f, ctx, {}) && leanOk(f), 30)
        .map((x) => ({ ...x, s: x.sim + 0.35 * m.pLike[x.film.idx] + (isFeel(lean) ? 0.1 * Math.min(1, feelFit(x.film, lean)) : 0) }))
        .sort((a, b) => b.s - a.s)
        .slice(0, 6);
    };
    // a feel can leave too few close films; then accept anything that leans that way at all
    const strict = pick(true);
    return strict.length >= 4 || !isFeel(lean) ? strict : pick(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center, ctx?.model, ctx?.seen.size, lean]);

  if (!center || !ctx)
    return (
      <main className="page">
        <p>That film isn&apos;t in Pickture&apos;s catalog.</p>
        <button className="btn secondary" onClick={back}>Go back</button>
      </main>
    );
  const m = ctx.model;
  const chosen = near.find((n) => n.film.id === sel) || near[0];
  const maxSim = Math.max(...near.map((n) => n.sim), 0.01);
  const mine = app.ratings.get(center.id);

  // Six spots in a hexagon around the centre poster. Each spot keeps clear of the
  // centre poster and its label; a less alike film sits a little further out.
  const W = width || 340;
  const H = Math.round((W * 9) / 7);
  const cx = W / 2;
  const cy = H * 0.45;
  const SPOTS = [
    { dx: -1, dy: -1 }, // upper left
    { dx: 1, dy: -1 }, // upper right
    { dx: -1, dy: 0 }, // left
    { dx: 1, dy: 0 }, // right
    { dx: -1, dy: 1 }, // lower left
    { dx: 1, dy: 1 }, // lower right
  ];
  const pos = near.map((n, i) => {
    const far = 1 - n.sim / maxSim; // 0 = most alike
    const sp = SPOTS[i];
    if (sp.dy === 0) return { x: cx + sp.dx * W * (0.31 + 0.05 * far), y: cy };
    return { x: cx + sp.dx * W * (0.22 + 0.03 * far), y: cy + sp.dy * H * (0.29 + 0.04 * far) };
  });

  return (
    <main className="page" style={{ gap: 14 }}>
      <div className="row" style={{ gap: 4, marginLeft: -12 }}>
        <button onClick={back} aria-label="Back" style={{ width: 44, height: 44, background: "none", border: 0, cursor: "pointer" }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <div>
          <h1 style={{ fontSize: 22 }}>More like {center.title}</h1>
          <p className="small muted">Closer means more alike. Tap one to recenter.</p>
        </div>
      </div>

      <div className="scroller" style={{ alignItems: "center" }}>
        <span className="small muted">Lean toward</span>
        {LEANS.map(([l, label]) => (
          <button key={l} className="chip sm" aria-pressed={lean === l} onClick={() => { setLean(lean === l ? null : l); setSel(null); }}>
            {label}
          </button>
        ))}
      </div>

      <div className="card map" ref={box} style={{ height: H }}>
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          {pos.map((p, i) => (
            <line key={i} x1={cx} y1={cy} x2={p.x} y2={p.y} stroke={near[i] === chosen ? "var(--accent)" : "#d6d1c6"} strokeWidth={near[i] === chosen ? 2.5 : 1.5} />
          ))}
        </svg>
        <div className="node center-node" style={{ left: cx, top: cy }}>
          <Poster film={center} w={64} h={96} />
          <span className="lbl" style={{ fontWeight: 700 }}>{center.title}</span>
          <span className="tiny muted">{mine?.rating != null ? `You: ${mine.rating}` : pct(m.pLike[center.idx])}</span>
        </div>
        {near.map((n, i) => (
          <button
            key={n.film.id}
            className="node"
            style={{ left: pos[i].x, top: pos[i].y }}
            aria-pressed={n === chosen}
            onClick={() => (n === chosen ? router.push(`/map/${n.film.id}`) : setSel(n.film.id))}
          >
            <Poster film={n.film} w={44} h={66} label={false} />
            <span className="lbl">{n.film.title}</span>
            <span className="tiny muted">{pct(m.pLike[n.film.idx])}</span>
          </button>
        ))}
        {!near.length && (
          <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", padding: "0 24px 32px", textAlign: "center", gap: 10 }}>
            <p className="small muted">{lean ? "Nothing unseen is close enough with that lean." : "Nothing close that you haven't seen."}</p>
            {lean && <button className="btn secondary small" onClick={() => setLean(null)}>Clear the lean</button>}
          </div>
        )}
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
