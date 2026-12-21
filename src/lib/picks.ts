import type { Catalog, Film } from "./catalog";
import type { Model } from "./model";

export type KindKey = "thriller" | "crime" | "horror" | "comedy" | "action" | "drama" | "scifi" | "romance" | "animation";
export type FeelKey = "feelgood" | "dark" | "fast" | "mindbending";
export type TimeKey = "short" | "two" | "any";

/** Row 1: the kind of film. A film counts if it has any of these genres. */
export const KINDS: Record<KindKey, { label: string; genres: string[] }> = {
  thriller: { label: "Thriller", genres: ["Thriller"] },
  crime: { label: "Crime", genres: ["Crime"] },
  horror: { label: "Horror", genres: ["Horror"] },
  comedy: { label: "Comedy", genres: ["Comedy"] },
  action: { label: "Action & Adventure", genres: ["Action", "Adventure"] },
  drama: { label: "Drama", genres: ["Drama"] },
  scifi: { label: "Sci-fi & Fantasy", genres: ["Science Fiction", "Fantasy"] },
  romance: { label: "Romance", genres: ["Romance"] },
  animation: { label: "Animation", genres: ["Animation"] },
};

const MIND_KW = [
  "surrealism", "surreal", "dream world", "absurd", "absurdism", "absurdist", "absurdist humor",
  "experimental cinema", "avant-garde", "psychedelic", "hallucination", "time loop", "alternate dimension", "parallel world",
  "parallel universe", "alternate universe", "alternate reality", "alternative reality", "reality vs fantasy", "loss of sense of reality",
  "simulated reality ", "nonlinear timeline", "mind game", "existentialism", "unreliable narrator", "memory loss",
];
const LIGHT_KW = ["feel-good", "heartwarming", "friendship", "found family", "christmas", "road trip", "buddy comedy", "romantic comedy", "coming of age"];

/** Row 2: how it should feel. Returns a fit score; higher fits better. */
export const FEELS: Record<FeelKey, { label: string; fit: (f: Film, kw: Set<string>) => number }> = {
  feelgood: {
    label: "Feel-good",
    fit: (f, kw) =>
      2 * (0.5 - f.ax[0]) + 0.2 * LIGHT_KW.filter((k) => kw.has(k)).length +
      (f.genres.some((g) => g === "Horror" || g === "War") ? -1.5 : 0) + (f.genres.includes("Family") ? 0.2 : 0),
  },
  dark: {
    label: "Dark",
    fit: (f) => 2 * (f.ax[0] - 0.5) + (f.genres.some((g) => g === "Family" || g === "Animation") ? -1 : 0) + (f.genres.includes("Comedy") ? -0.4 : 0),
  },
  fast: { label: "Fast-paced", fit: (f) => 2 * (f.ax[1] - 0.5) },
  mindbending: {
    label: "Mind-bending",
    fit: (f, kw) => {
      const hits = MIND_KW.filter((k) => kw.has(k)).length;
      return hits ? 0.4 * Math.min(hits, 3) + 0.5 * f.ax[2] : -2;
    },
  },
};

export function kindOk(f: Film, kind: KindKey | null | undefined): boolean {
  return !kind || f.genres.some((g) => KINDS[kind].genres.includes(g));
}

export function feelFit(f: Film, feel: FeelKey | null | undefined): number {
  if (!feel) return 0;
  return FEELS[feel].fit(f, new Set(f.keywords.map((k) => k.toLowerCase())));
}

export const TIMES: Record<TimeKey, { label: string; max: number }> = {
  short: { label: "Under 90 min", max: 95 },
  two: { label: "About 2 hrs", max: 135 },
  any: { label: "Any length", max: 999 },
};

export type Filters = {
  kind?: KindKey | null;
  feel?: FeelKey | null;
  time?: TimeKey;
  servicesOnly?: boolean;
  services?: string[];
  decade?: number;
  list?: string; // IMDB | SS | AFI
  watchlistOnly?: boolean;
  lean?: "funnier" | "shorter" | "older" | null;
};

export type Context = {
  cat: Catalog;
  model: Model;
  seen: Set<number>; // tmdb ids watched, or marked Already seen / Not for me
  watchlist: Set<number>;
  moreLike: number[]; // film idx the person asked for more of
};

const REPACK = /whole bloody affair|trilogy|double feature|collection|extended edition|director's cut/i;
const THIS_YEAR = new Date().getFullYear();

/** Very new films have few ratings and inflated averages, so ask more of them before trusting a pick. */
export function trusted(f: Film): boolean {
  return f.votes >= (f.year >= THIS_YEAR - 1 ? 1500 : 400);
}

export function passes(f: Film, ctx: Context, flt: Filters): boolean {
  if (ctx.seen.has(f.id)) return false;
  if ((f.runtime && f.runtime < 60) || REPACK.test(f.title)) return false;
  // TV specials and spin-offs (Sherlock, Miraculous…) assume you watch the show
  if (f.genres.includes("TV Movie")) return false;
  if (!kindOk(f, flt.kind)) return false;
  const t = TIMES[flt.time || "any"];
  if (f.runtime && f.runtime > t.max) return false;
  if (flt.time && flt.time !== "any" && !f.runtime) return false;
  if (flt.servicesOnly && flt.services?.length && !f.services.some((s) => flt.services!.includes(s))) return false;
  if (flt.decade && Math.floor(f.year / 10) * 10 !== flt.decade) return false;
  if (flt.list && !f.lists?.[flt.list]) return false;
  if (flt.watchlistOnly && !ctx.watchlist.has(f.id)) return false;
  return true;
}

export function score(f: Film, ctx: Context, flt: Filters): number {
  const m = ctx.model;
  let s = m.pr[f.idx] + 0.25 * Math.max(-1, Math.min(1, feelFit(f, flt.feel)));
  if (ctx.watchlist.has(f.id)) s += 0.08;
  if (flt.lean === "funnier") s += f.genres.includes("Comedy") ? 0.5 : -0.2;
  if (flt.lean === "shorter") s += f.runtime && f.runtime < 105 ? 0.3 : -0.2;
  if (flt.lean === "older") s += f.year && f.year < 1985 ? 0.4 : -0.2;
  if (f.votes < 300) s -= 0.4;
  return s;
}

/**
 * The fit a film needs for a feel: better than 60% of trusted films of the chosen kind,
 * so "Crime + Dark" means the darker crime films, not just any dark film.
 */
const barCache = new WeakMap<Catalog, Map<string, number>>();
export function feelBar(cat: Catalog, feel: FeelKey, kind: KindKey | null | undefined): number {
  let m = barCache.get(cat);
  if (!m) barCache.set(cat, (m = new Map()));
  const key = feel + "|" + (kind || "");
  if (!m.has(key)) {
    const fits = cat.films.filter((f) => trusted(f) && kindOk(f, kind)).map((f) => feelFit(f, feel)).sort((a, b) => a - b);
    m.set(key, Math.max(0.05, fits[Math.floor(fits.length * 0.6)] ?? 0.05));
  }
  return m.get(key)!;
}

/** Tonight: a top pick, a safe bet and a wildcard, all confident. */
export function tonight(ctx: Context, flt: Filters, skip: Set<number> = new Set()) {
  const { cat, model } = ctx;
  const bar = flt.feel ? feelBar(cat, flt.feel, flt.kind) : -Infinity;
  const pool = cat.films.filter((f) => trusted(f) && !skip.has(f.id) && passes(f, ctx, flt) && (!flt.feel || feelFit(f, flt.feel) >= bar));
  // Ranked mainly by how likely you are to like it; the mood only nudges among films that already fit.
  const ranked = pool
    .map((f) => {
      const fit = flt.feel ? Math.min(1, feelFit(f, flt.feel) - bar) : 0;
      return { f, s: model.pLike[f.idx] + 0.06 * fit + 0.03 * Math.min(1, model.evidence[f.idx]) + (ctx.watchlist.has(f.id) ? 0.03 : 0) };
    })
    .filter((x) => model.pLike[x.f.idx] >= 0.6)
    .sort((a, b) => b.s - a.s);
  const top = ranked[0]?.f || null;
  // safe bet: a widely seen, well-liked film you're very likely to enjoy
  const safe =
    ranked
      .filter((x) => x.f !== top)
      .slice(0, 25)
      .sort((a, b) => model.pLike[b.f.idx] + Math.log10(b.f.votes) * 0.03 - (model.pLike[a.f.idx] + Math.log10(a.f.votes) * 0.03))[0]?.f || null;
  // wildcard: something more adventurous that you'd still probably like
  const wild =
    ranked
      .filter((x) => x.f !== top && x.f !== safe && model.pLike[x.f.idx] >= 0.65)
      .slice(0, 150)
      .sort((a, b) => b.s + 0.25 * b.f.ax[2] - (a.s + 0.25 * a.f.ax[2]))[0]?.f || null;
  // the top pick should never show a lower chance than the safe bet beside it
  if (top && safe && model.pLike[safe.idx] > model.pLike[top.idx]) return { top: safe, safe: top, wild, count: ranked.length };
  return { top, safe, wild, count: ranked.length };
}

export function ranked(ctx: Context, flt: Filters, limit = 200) {
  return ctx.cat.films
    .filter((f) => passes(f, ctx, flt))
    .map((f) => ({ f, s: score(f, ctx, flt) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.f);
}

/** "Because you loved" rows: your best-rated films, each with its closest unseen films. */
export function becauseRows(ctx: Context, flt: Filters, rows = 6, per = 8) {
  const { cat, model } = ctx;
  const anchors = [...model.rated.entries()]
    .filter(([, r]) => r >= 4.5)
    .map(([i, r]) => ({ f: cat.films[i], r }))
    .sort((a, b) => b.r - a.r || b.f.votes - a.f.votes);
  const used = new Set<number>();
  const out: { anchor: Film; rating: number; films: Film[] }[] = [];
  for (const a of anchors) {
    if (out.length >= rows) break;
    const near = model
      .similar(a.f.idx, (f) => trusted(f) && !used.has(f.id) && passes(f, ctx, flt) && model.pLike[f.idx] >= 0.5, 40)
      .map((x) => ({ f: x.film, s: x.sim * 2 + score(x.film, ctx, flt) }))
      .sort((p, q) => q.s - p.s)
      .slice(0, per)
      .map((x) => x.f);
    if (near.length < 4) continue;
    near.forEach((f) => used.add(f.id));
    out.push({ anchor: a.f, rating: a.r, films: near });
  }
  return out;
}

/** Party rooms share one pool: well-known films. Each member uploads their own chance-you'll-like-it for it. */
export function partyScores(ctx: Context, flt: Filters): string {
  const { cat, model } = ctx;
  const parts: string[] = [];
  for (const f of cat.films) {
    if (f.votes < 1500 || !trusted(f) || !passes(f, ctx, { time: flt.time })) continue;
    // your kind and feel lift the films that match them, so the group lands on a mix of everyone's asks
    let p = model.pLike[f.idx];
    if (flt.kind) p += kindOk(f, flt.kind) ? 0.06 : -0.06;
    if (flt.feel) p += 0.04 * Math.max(-1, Math.min(1, feelFit(f, flt.feel)));
    p = Math.max(0, Math.min(0.99, p));
    parts.push(`${f.id}:${Math.round(p * 100)}`);
  }
  return parts.join(",");
}

export function parseScores(s: string | null | undefined): Map<number, number> {
  const m = new Map<number, number>();
  (s || "").split(",").forEach((p) => {
    const [id, v] = p.split(":");
    if (id && v) m.set(Number(id), Number(v) / 100);
  });
  return m;
}

/** Group pick: films nobody has seen, ranked by the person who'd like it least, then the average. */
export function groupPick(members: { name: string; scores: Map<number, number> }[], limit = 5) {
  if (!members.length) return [];
  const [first, ...rest] = members;
  const out: { id: number; min: number; avg: number; each: number[] }[] = [];
  for (const [id, p0] of first.scores) {
    const each = [p0];
    let ok = true;
    for (const m of rest) {
      const p = m.scores.get(id);
      if (p == null) {
        ok = false;
        break;
      }
      each.push(p);
    }
    if (!ok) continue;
    const min = Math.min(...each);
    out.push({ id, min, avg: each.reduce((a, b) => a + b, 0) / each.length, each });
  }
  return out.sort((a, b) => b.min - a.min || b.avg - a.avg).slice(0, limit);
}
