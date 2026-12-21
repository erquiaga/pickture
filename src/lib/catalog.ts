export type Film = {
  idx: number;
  id: number;
  title: string;
  orig: string | null;
  year: number;
  runtime: number;
  genres: string[];
  directors: string[];
  cast: string[];
  keywords: string[];
  countries: string[];
  lang: string;
  va: number; // TMDB average, 0-10
  votes: number;
  poster: string;
  services: string[];
  rent: boolean;
  lists: Record<string, number> | null;
  recs: number[];
  pop: number;
  /** Metascore 0-100, when OMDb has one */
  mc?: number;
  /** mood axes, 0-1 percentiles: [heavy, pace, challenge] */
  ax: [number, number, number];
};

export type Catalog = {
  films: Film[];
  byId: Map<number, Film>;
  built: string;
  services: string[];
  genres: string[];
};

type Raw = {
  built: string;
  voc: { g: string[]; k: string[]; p: string[]; s: string[]; c: string[]; l: string[] };
  films: [
    number, string, string | 0, number, number, number[], number[], number[], number[], number[], number,
    number, number, string, number[], number, Record<string, number> | 0, number[], number,
  ][];
};

let loading: Promise<Catalog> | null = null;

export function loadCatalog(onProgress?: (fraction: number) => void): Promise<Catalog> {
  if (!loading) {
    loading = (async () => {
      const [res, sc] = await Promise.all([fetch("/catalog/catalog.json"), fetch("/catalog/scores.json").catch(() => null)]);
      if (!res.ok) throw new Error("Could not load the film catalog");
      const raw: Raw = await res.json();
      const scores: Record<string, number> = sc && sc.ok ? await sc.json().catch(() => ({})) : {};
      onProgress?.(1);
      const cat = build(raw);
      for (const f of cat.films) if (scores[f.id] != null) f.mc = scores[f.id];
      return cat;
    })();
    loading.catch(() => (loading = null));
  }
  return loading;
}

const HEAVY_G: Record<string, number> = { Drama: 1, War: 1.5, History: 0.8, Crime: 0.6, Horror: 0.7, Comedy: -1.2, Animation: -0.8, Family: -1.5, Music: -0.4, Romance: -0.2, Adventure: -0.4, Fantasy: -0.3 };
const HEAVY_K = ["grief", "death", "suicide", "depression", "war", "abuse", "holocaust", "cancer", "addiction", "tragedy", "loss of loved one", "dying and death", "murder", "dysfunctional family", "poverty", "racism", "loneliness", "trauma", "genocide", "terminal illness"];
const LIGHT_K = ["friendship", "christmas", "feel-good", "road trip", "buddy comedy", "parody", "spoof", "romantic comedy", "summer", "heartwarming"];
const FAST_G: Record<string, number> = { Action: 1.3, Thriller: 1, Adventure: 0.8, Crime: 0.4, Horror: 0.4, "Science Fiction": 0.3, Drama: -0.6, Romance: -0.6, Documentary: -0.6, History: -0.4 };
const FAST_K = ["heist", "chase", "car chase", "race against time", "revenge", "survival", "shootout", "escape", "assassin", "martial arts", "fight", "hitman", "bank robbery", "kidnapping"];
const SLOW_K = ["slow cinema", "meditative", "contemplative", "melancholy", "character study", "minimalism", "introspective", "philosophy", "marriage"];
const CHAL_K = ["surrealism", "experimental", "avant-garde", "arthouse", "black and white", "nonlinear timeline", "existentialism", "philosophy", "dream", "silent film", "mind-bending"];

function build(raw: Raw): Catalog {
  const v = raw.voc;
  const films: Film[] = raw.films.map((r, idx) => ({
    idx,
    id: r[0],
    title: r[1],
    orig: r[2] || null,
    year: r[3],
    runtime: r[4],
    genres: r[5].map((i) => v.g[i]),
    directors: r[6].map((i) => v.p[i]),
    cast: r[7].map((i) => v.p[i]),
    keywords: r[8].map((i) => v.k[i]),
    countries: r[9].map((i) => v.c[i]),
    lang: v.l[r[10]],
    va: r[11] / 10,
    votes: r[12],
    poster: r[13],
    services: r[14].map((i) => v.s[i]),
    rent: r[15] === 1,
    lists: r[16] || null,
    recs: r[17],
    pop: r[18],
    ax: [0, 0, 0],
  }));

  // Mood axes as percentiles across the catalog
  const raws = films.map((f) => {
    const kw = new Set(f.keywords.map((k) => k.toLowerCase()));
    const has = (list: string[]) => list.reduce((n, k) => n + (kw.has(k) ? 1 : 0), 0);
    const rt = f.runtime || 110;
    const heavy = f.genres.reduce((s, g) => s + (HEAVY_G[g] || 0), 0) + 0.6 * has(HEAVY_K) - 0.6 * has(LIGHT_K);
    const pace = f.genres.reduce((s, g) => s + (FAST_G[g] || 0), 0) + 0.6 * has(FAST_K) - 0.6 * has(SLOW_K) - (rt - 110) / 40;
    const chal =
      -Math.log1p(f.votes) / 2 + (f.lang !== "en" ? 1.2 : 0) + Math.max(0, (1975 - f.year) / 20) + (rt > 150 ? 0.8 : 0) +
      0.8 * has(CHAL_K) + (f.lists?.SS ? 1.2 : 0);
    return [heavy, pace, chal];
  });
  for (let a = 0; a < 3; a++) {
    const order = raws.map((x, i) => [x[a], i] as const).sort((p, q) => p[0] - q[0]);
    order.forEach(([, i], rank) => (films[i].ax[a] = rank / (films.length - 1)));
  }

  const byId = new Map<number, Film>();
  films.forEach((f) => byId.set(f.id, f));
  return { films, byId, built: raw.built, services: v.s, genres: v.g.slice().sort() };
}

const ovCache = new Map<number, Promise<Record<string, string>>>();
export async function overview(id: number): Promise<string> {
  const shard = id % 64;
  if (!ovCache.has(shard)) {
    ovCache.set(shard, fetch(`/catalog/ov/${shard}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
  }
  const d = await ovCache.get(shard)!;
  return d[String(id)] || "";
}

export function posterUrl(f: Film, size: "w185" | "w342" | "w500" = "w342"): string | null {
  return f.poster ? `https://image.tmdb.org/t/p/${size}/${f.poster}` : null;
}

export function normTitle(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "");
}
