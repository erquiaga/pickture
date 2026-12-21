import type { Catalog, Film } from "./catalog";
import type { Model } from "./model";

export type MoodKey = "tense" | "funny" | "cozy" | "moving" | "weird";
export type TimeKey = "short" | "two" | "any";

type Mood = {
  label: string;
  ax: [number | null, number | null, number | null]; // heavy, pace, challenge targets
  boost: Record<string, number>;
  pen?: Record<string, number>;
  kw?: string[];
  needGenre?: string[];
  needKw?: boolean; // must match at least one keyword
};

export const MOODS: Record<MoodKey, Mood> = {
  tense: { label: "Tense", ax: [0.65, 0.75, null], boost: { Thriller: 0.45, Crime: 0.3, Mystery: 0.35, Horror: 0.2 }, needGenre: ["Thriller", "Crime", "Mystery", "Horror", "War", "Action"] },
  funny: { label: "Funny", ax: [0.15, 0.6, null], boost: { Comedy: 0.7 }, pen: { War: 0.6, Horror: 0.5 }, needGenre: ["Comedy"] },
  cozy: { label: "Cozy", ax: [0.15, 0.45, 0.25], boost: { Comedy: 0.3, Animation: 0.35, Family: 0.3, Romance: 0.25 }, pen: { Horror: 0.8, War: 0.6, Thriller: 0.3 } },
  moving: { label: "Moving", ax: [0.75, 0.3, null], boost: { Drama: 0.35, Romance: 0.2 }, kw: ["grief", "coming of age", "loneliness", "nostalgia", "friendship", "family relationships"], needGenre: ["Drama"] },
  weird: {
    label: "Weird",
    ax: [null, null, 0.7],
    boost: { Fantasy: 0.15, "Science Fiction": 0.15 },
    kw: [
      "surrealism", "surreal", "dreams", "dream world", "dream sequence", "nightmare", "absurd", "absurdism", "absurdist", "absurdist humor",
      "experimental cinema", "avant-garde", "psychedelic", "hallucination", "time loop", "alternate dimension", "parallel world", "parallel universe",
      "alternate universe", "alternate reality", "alternative reality", "reality vs fantasy", "loss of sense of reality", "simulated reality ",
      "nonlinear timeline", "mind game", "identity crisis", "existentialism", "dark comedy", "eccentric",
    ],
    needKw: true,
  },
};

export const TIMES: Record<TimeKey, { label: string; max: number }> = {
  short: { label: "Under 90 min", max: 95 },
  two: { label: "About 2 hrs", max: 135 },
  any: { label: "Any length", max: 999 },
};

export type Filters = {
  mood?: MoodKey | null;
  time?: TimeKey;
  servicesOnly?: boolean;
  services?: string[];
  genre?: string;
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

export function moodFit(f: Film, mood: MoodKey | null | undefined): number {
  if (!mood) return 0;
  const m = MOODS[mood];
  let s = 0;
  const diffs = m.ax.map((t, a) => (t == null ? null : Math.abs(f.ax[a] - t))).filter((d): d is number => d != null);
  if (diffs.length) s += 1.3 * (1 - diffs.reduce((a, b) => a + b, 0) / diffs.length - 0.62);
  f.genres.forEach((g) => (s += (m.boost[g] || 0) - (m.pen?.[g] || 0)));
  if (m.kw) {
    const kw = new Set(f.keywords.map((k) => k.toLowerCase()));
    const hits = m.kw.filter((k) => kw.has(k)).length;
    s += (m.needKw ? 0.3 : 0.15) * Math.min(hits, 3);
    if (m.needKw && !hits) s -= 1.2;
  }
  if (m.needGenre && !f.genres.some((g) => m.needGenre!.includes(g))) s -= 1.2;
  return s;
}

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
  if (f.genres.includes("TV Movie") && flt.genre !== "TV Movie") return false;
  const t = TIMES[flt.time || "any"];
  if (f.runtime && f.runtime > t.max) return false;
  if (flt.time && flt.time !== "any" && !f.runtime) return false;
  if (flt.servicesOnly && flt.services?.length && !f.services.some((s) => flt.services!.includes(s))) return false;
  if (flt.genre && !f.genres.includes(flt.genre)) return false;
  if (flt.decade && Math.floor(f.year / 10) * 10 !== flt.decade) return false;
  if (flt.list && !f.lists?.[flt.list]) return false;
  if (flt.watchlistOnly && !ctx.watchlist.has(f.id)) return false;
  return true;
}

export function score(f: Film, ctx: Context, flt: Filters): number {
  const m = ctx.model;
  let s = m.pr[f.idx] + moodFit(f, flt.mood);
  if (ctx.watchlist.has(f.id)) s += 0.08;
  if (flt.lean === "funnier") s += f.genres.includes("Comedy") ? 0.5 : -0.2;
  if (flt.lean === "shorter") s += f.runtime && f.runtime < 105 ? 0.3 : -0.2;
  if (flt.lean === "older") s += f.year && f.year < 1985 ? 0.4 : -0.2;
  if (f.votes < 300) s -= 0.4;
  return s;
}

/** How well each film fits each mood, as a percentile among trusted films (cached per catalog). */
const fitCache = new WeakMap<Catalog, Map<MoodKey, number>>();
function moodBar(cat: Catalog, mood: MoodKey): number {
  let m = fitCache.get(cat);
  if (!m) fitCache.set(cat, (m = new Map()));
  if (!m.has(mood)) {
    const fits = cat.films.filter(trusted).map((f) => moodFit(f, mood)).sort((a, b) => a - b);
    // a film has to fit the mood better than two thirds of the catalog
    m.set(mood, fits[Math.floor(fits.length * 0.67)] ?? 0.15);
  }
  return m.get(mood)!;
}

/** Tonight: a top pick, a safe bet and a wildcard, all confident. */
export function tonight(ctx: Context, flt: Filters, skip: Set<number> = new Set()) {
  const { cat, model } = ctx;
  const bar = flt.mood ? Math.max(0.15, moodBar(cat, flt.mood)) : -Infinity;
  const pool = cat.films.filter((f) => trusted(f) && !skip.has(f.id) && passes(f, ctx, flt) && (!flt.mood || moodFit(f, flt.mood) >= bar));
  // Ranked mainly by how likely you are to like it; the mood only nudges among films that already fit.
  const ranked = pool
    .map((f) => {
      const fit = flt.mood ? Math.min(1, moodFit(f, flt.mood) - bar) : 0;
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
    const p = Math.max(0, Math.min(0.99, model.pLike[f.idx] + 0.08 * moodFit(f, flt.mood)));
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
