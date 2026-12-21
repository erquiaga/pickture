import type { Catalog, Film } from "./catalog";

/**
 * Pickture's taste model, run in the browser.
 *
 * For every film it combines:
 *  - how you rate the genres, directors, cast, keywords, decades, countries and languages it shares with films you've rated
 *  - how you rated the 25 rated films most like it (nearest neighbours)
 *  - whether films you rated recommend it on TMDB
 *  - what TMDB voters think of it
 * A ridge regression learns how much each signal matters for you, trained on features computed with the film held out
 * (5 folds), so the weights aren't fooled by a film predicting itself. A logistic curve then turns the predicted rating
 * into "chance you'll rate it 3.5 or higher", fitted on those same held-out predictions.
 */

const TYPE_W: Record<string, number> = { g: 1.0, d: 2.0, c: 0.6, k: 0.5, y: 0.7, o: 0.5, l: 0.6 };
const TYPES = ["g", "d", "c", "k", "y", "o", "l"] as const;
const NF = 16;
// keywords that make poor or upsetting "reasons" to watch something
const SENSITIVE =
  /rape|sexual|abuse|suicide|disab|incest|pedophil|torture|self-harm|addiction|overdose|cancer|holocaust|genocide|racism|slavery|murder|death|dying|violence|gore|nudity|sex|based on|duringcreditsstinger|aftercreditsstinger|woman director|lgbt|gay|lesbian|transgender|concert|biography/i;

type Vec = { tok: Int32Array; val: Float32Array; types: Uint8Array };

export type Reason =
  | { kind: "anchor"; film: Film; rating: number }
  | { kind: "token"; type: string; name: string; avg: number; n: number };

export type Model = {
  mu: number;
  rated: Map<number, number>; // film idx -> rating
  pr: Float32Array; // predicted rating per film idx
  pLike: Float32Array;
  pLove: Float32Array;
  evidence: Float32Array; // how much rated data sits behind the prediction
  likeCurve: [number, number];
  loveCurve: [number, number];
  accuracy: { withinHalf: number; n: number } | null;
  similar: (idx: number, pool?: (f: Film) => boolean, k?: number) => { film: Film; sim: number }[];
  reasons: (idx: number) => Reason[];
  tokenName: (t: number) => { type: string; name: string };
  tokenStats: (type: string, minN: number) => { name: string; avg: number; n: number }[];
};

let vecCache: { cat: Catalog; vecs: Vec[]; names: string[]; typeOf: Uint8Array } | null = null;

function vectors(cat: Catalog) {
  if (vecCache && vecCache.cat === cat) return vecCache;
  const ids = new Map<string, number>();
  const names: string[] = [];
  const typeList: number[] = [];
  const raw: { t: number[]; w: number[] }[] = [];
  const add = (key: string, type: number) => {
    let id = ids.get(key);
    if (id === undefined) {
      id = names.length;
      ids.set(key, id);
      names.push(key);
      typeList.push(type);
    }
    return id;
  };
  for (const f of cat.films) {
    const t: number[] = [];
    const w: number[] = [];
    const push = (type: string, name: string) => {
      const id = add(`${type}:${name}`, TYPES.indexOf(type as (typeof TYPES)[number]));
      if (!t.includes(id)) {
        t.push(id);
        w.push(TYPE_W[type]);
      }
    };
    f.genres.forEach((x) => push("g", x));
    f.directors.forEach((x) => push("d", x));
    f.cast.forEach((x) => push("c", x));
    f.keywords.forEach((x) => push("k", x));
    if (f.year) push("y", String(Math.floor(f.year / 10) * 10));
    f.countries.forEach((x) => push("o", x));
    push("l", f.lang);
    raw.push({ t, w });
  }
  const df = new Float32Array(names.length);
  raw.forEach((r) => r.t.forEach((id) => (df[id] += 1)));
  const N = cat.films.length;
  const vecs: Vec[] = raw.map((r) => {
    const val = new Float32Array(r.t.length);
    let norm = 0;
    r.t.forEach((id, j) => {
      val[j] = r.w[j] * Math.log(N / (1 + df[id]));
      norm += val[j] * val[j];
    });
    norm = Math.sqrt(norm) || 1;
    for (let j = 0; j < val.length; j++) val[j] /= norm;
    return { tok: Int32Array.from(r.t), val, types: Uint8Array.from(r.t.map((id) => typeList[id])) };
  });
  vecCache = { cat, vecs, names, typeOf: Uint8Array.from(typeList) };
  return vecCache;
}

type Stats = {
  ts: Float64Array;
  tc: Float64Array;
  inv: Map<number, { i: number; x: number }[]>;
  recby: Map<number, number[]>;
  acc: Float64Array; // scratch space, indexed by film idx
  touched: Int32Array;
};

function buildStats(train: number[], dev: Map<number, number>, vecs: Vec[], cat: Catalog, ntok: number): Stats {
  const ts = new Float64Array(ntok);
  const tc = new Float64Array(ntok);
  const inv = new Map<number, { i: number; x: number }[]>();
  const recby = new Map<number, number[]>();
  for (const i of train) {
    const d = dev.get(i)!;
    const v = vecs[i];
    for (let j = 0; j < v.tok.length; j++) {
      ts[v.tok[j]] += d;
      tc[v.tok[j]] += 1;
      let p = inv.get(v.tok[j]);
      if (!p) inv.set(v.tok[j], (p = []));
      p.push({ i, x: v.val[j] });
    }
    for (const rid of cat.films[i].recs) {
      const f = cat.byId.get(rid);
      if (!f) continue;
      let p = recby.get(f.idx);
      if (!p) recby.set(f.idx, (p = []));
      p.push(i);
    }
  }
  return { ts, tc, inv, recby, acc: new Float64Array(cat.films.length), touched: new Int32Array(train.length + 1) };
}

function features(i: number, S: Stats, dev: Map<number, number>, vecs: Vec[], cat: Catalog, out: Float64Array, ev?: Float32Array) {
  const v = vecs[i];
  const f = cat.films[i];
  const s = new Float64Array(7);
  const c = new Float64Array(7);
  for (let j = 0; j < v.tok.length; j++) {
    const t = v.tok[j];
    if (S.tc[t] > 0) {
      s[v.types[j]] += S.ts[t] / (S.tc[t] + 4);
      c[v.types[j]] += 1;
    }
  }
  for (let k = 0; k < 7; k++) out[k] = c[k] ? s[k] / c[k] : 0;
  // nearest rated neighbours
  const acc = S.acc;
  const touched = S.touched;
  let nt = 0;
  for (let j = 0; j < v.tok.length; j++) {
    const p = S.inv.get(v.tok[j]);
    if (!p) continue;
    const x = v.val[j];
    for (let q = 0; q < p.length; q++) {
      const r = p[q];
      if (r.i === i) continue;
      if (acc[r.i] === 0) touched[nt++] = r.i;
      acc[r.i] += x * r.x;
    }
  }
  // keep the 25 most similar
  const topI: number[] = [];
  const topS: number[] = [];
  for (let q = 0; q < nt; q++) {
    const j = touched[q];
    const sv = acc[j];
    acc[j] = 0;
    if (topS.length < 25 || sv > topS[topS.length - 1]) {
      let pos = topS.length;
      while (pos > 0 && topS[pos - 1] < sv) pos--;
      topS.splice(pos, 0, sv);
      topI.splice(pos, 0, j);
      if (topS.length > 25) {
        topS.pop();
        topI.pop();
      }
    }
  }
  let num = 0;
  let den = 0.15;
  for (let q = 0; q < topI.length; q++) {
    num += topS[q] * dev.get(topI[q])!;
    den += topS[q];
  }
  out[7] = num / den;
  if (ev) ev[i] = topS.slice(0, 5).reduce((a, b) => a + b, 0);
  const rb = (S.recby.get(i) || []).filter((j) => j !== i);
  out[8] = rb.reduce((a, j) => a + dev.get(j)!, 0) / (rb.length + 2);
  out[9] = Math.log1p(rb.length);
  out[10] = (f.va * f.votes + 6.6 * 300) / (f.votes + 300);
  out[11] = Math.log1p(f.votes);
  out[12] = f.year || 2000;
  out[13] = f.runtime || 110;
  out[14] = Math.log1p(f.pop);
  out[15] = f.lists ? 1 : 0;
}

/** Ridge regression on standardized features. Returns a predictor. */
function ridge(X: Float64Array[], y: number[], lambda: number) {
  const n = X.length;
  const mean = new Float64Array(NF);
  const sd = new Float64Array(NF);
  for (const x of X) for (let k = 0; k < NF; k++) mean[k] += x[k] / n;
  for (const x of X) for (let k = 0; k < NF; k++) sd[k] += (x[k] - mean[k]) ** 2 / n;
  for (let k = 0; k < NF; k++) sd[k] = Math.sqrt(sd[k]) || 1;
  const ym = y.reduce((a, b) => a + b, 0) / n;
  const A = Array.from({ length: NF }, () => new Float64Array(NF + 1));
  X.forEach((x, r) => {
    const z = Array.from(x, (v, k) => (v - mean[k]) / sd[k]);
    for (let a = 0; a < NF; a++) {
      for (let b = 0; b < NF; b++) A[a][b] += z[a] * z[b];
      A[a][NF] += z[a] * (y[r] - ym);
    }
  });
  for (let a = 0; a < NF; a++) A[a][a] += lambda;
  // Gaussian elimination
  for (let col = 0; col < NF; col++) {
    let piv = col;
    for (let r = col + 1; r < NF; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    [A[col], A[piv]] = [A[piv], A[col]];
    const d = A[col][col] || 1e-9;
    for (let r = 0; r < NF; r++) {
      if (r === col) continue;
      const m = A[r][col] / d;
      if (m) for (let k = col; k <= NF; k++) A[r][k] -= m * A[col][k];
    }
  }
  const w = A.map((row, k) => row[NF] / (row[k] || 1e-9));
  return (x: Float64Array) => {
    let s = ym;
    for (let k = 0; k < NF; k++) s += w[k] * ((x[k] - mean[k]) / sd[k]);
    return s;
  };
}

function logistic(p: number[], y: number[]): [number, number] {
  let a = 1.5;
  let b = -5;
  for (let it = 0; it < 50; it++) {
    let ga = 0, gb = 0, haa = 0, hab = 0, hbb = 0;
    for (let i = 0; i < p.length; i++) {
      const s = 1 / (1 + Math.exp(-(a * p[i] + b)));
      const e = s - y[i];
      const w = s * (1 - s) + 1e-6;
      ga += e * p[i]; gb += e; haa += w * p[i] * p[i]; hab += w * p[i]; hbb += w;
    }
    haa += 0.01; hbb += 0.01; // light prior keeps it stable on small data
    const det = haa * hbb - hab * hab;
    const da = (hbb * ga - hab * gb) / det;
    const db = (haa * gb - hab * ga) / det;
    a -= da; b -= db;
    if (Math.abs(da) + Math.abs(db) < 1e-6) break;
  }
  return [a, b];
}

export const sigmoid = (c: [number, number], x: number) => 1 / (1 + Math.exp(-(c[0] * x + c[1])));

export function train(cat: Catalog, ratings: Map<number, number>, onStep?: (label: string) => void): Model {
  const { vecs, names, typeOf } = vectors(cat);
  const ntok = names.length;
  const rated = new Map<number, number>();
  for (const [id, r] of ratings) {
    const f = cat.byId.get(id);
    if (f && r != null) rated.set(f.idx, r);
  }
  const R = [...rated.keys()];
  const n = R.length;
  const mu = n ? R.reduce((a, i) => a + rated.get(i)!, 0) / n : 3.5;
  const dev = new Map<number, number>(R.map((i) => [i, rated.get(i)! - mu]));
  const pr = new Float32Array(cat.films.length);
  const evidence = new Float32Array(cat.films.length);

  let predict: (x: Float64Array) => number;
  let likeCurve: [number, number] = [1.54, -4.74];
  let loveCurve: [number, number] = [1.24, -6.13];
  let accuracy: Model["accuracy"] = null;
  let stretch = 1;

  if (n >= 20) {
    onStep?.("Learning what you like");
    // features with each film held out (5 folds)
    const fold = R.map((i) => (i * 2654435761) % 5);
    const Xoof = R.map(() => new Float64Array(NF));
    for (let k = 0; k < 5; k++) {
      const S = buildStats(R.filter((_, j) => fold[j] !== k), dev, vecs, cat, ntok);
      R.forEach((i, j) => fold[j] === k && features(i, S, dev, vecs, cat, Xoof[j]));
    }
    const y = R.map((i) => dev.get(i)!);
    // honest accuracy: train on 4 folds of held-out features, test on the 5th
    const oof = new Array(n).fill(0);
    for (let k = 0; k < 5; k++) {
      const tr = R.map((_, j) => j).filter((j) => fold[j] !== k);
      const p = ridge(tr.map((j) => Xoof[j]), tr.map((j) => y[j]), 20);
      R.forEach((_, j) => fold[j] === k && (oof[j] = p(Xoof[j])));
    }
    predict = ridge(Xoof, y, 20);
    const sd = (a: number[]) => {
      const m = a.reduce((s, v) => s + v, 0) / a.length;
      return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length);
    };
    stretch = Math.min(2, Math.max(1, (sd(y) / (sd(oof) || 1)) * 0.75));
    const oofR = oof.map((p) => mu + p * stretch);
    const real = R.map((i) => rated.get(i)!);
    accuracy = {
      withinHalf: real.filter((r, j) => Math.abs(Math.round(oofR[j] * 2) / 2 - r) <= 0.5).length / n,
      n,
    };
    if (real.some((r) => r >= 3.5) && real.some((r) => r < 3.5)) likeCurve = logistic(oofR, real.map((r) => (r >= 3.5 ? 1 : 0)));
    if (real.some((r) => r >= 4.5) && real.some((r) => r < 4.5)) loveCurve = logistic(oofR, real.map((r) => (r >= 4.5 ? 1 : 0)));
  } else {
    // too few ratings to learn weights: lean on the crowd
    predict = (x) => (x[10] - 6.6) * 0.45 + x[7] * 0.5;
  }

  onStep?.("Scoring 21,000 films for you");
  const S = buildStats(R, dev, vecs, cat, ntok);
  const x = new Float64Array(NF);
  for (let i = 0; i < cat.films.length; i++) {
    features(i, S, dev, vecs, cat, x, evidence);
    pr[i] = Math.min(5, Math.max(0.5, mu + predict(x) * stretch));
  }
  const pLike = Float32Array.from(pr, (p) => sigmoid(likeCurve, p));
  const pLove = Float32Array.from(pr, (p) => sigmoid(loveCurve, p));

  const similar: Model["similar"] = (idx, pool, k = 8) => {
    const v = vecs[idx];
    const sims = new Map<number, number>();
    // candidates share at least one director, cast member or keyword, or a genre
    const tokSet = new Map<number, number>();
    v.tok.forEach((t, j) => tokSet.set(t, v.val[j]));
    for (let i = 0; i < cat.films.length; i++) {
      if (i === idx) continue;
      const w = vecs[i];
      let s = 0;
      for (let j = 0; j < w.tok.length; j++) {
        const a = tokSet.get(w.tok[j]);
        if (a) s += a * w.val[j];
      }
      if (s > 0.05) sims.set(i, s);
    }
    return [...sims.entries()]
      .filter(([i]) => !pool || pool(cat.films[i]))
      .sort((a, b) => b[1] - a[1])
      .slice(0, k)
      .map(([i, sim]) => ({ film: cat.films[i], sim }));
  };

  const reasons: Model["reasons"] = (idx) => {
    const out: Reason[] = [];
    const v = vecs[idx];
    const sims = new Map<number, number>();
    for (let j = 0; j < v.tok.length; j++) {
      const p = S.inv.get(v.tok[j]);
      if (!p) continue;
      for (const q of p) if (q.i !== idx && rated.get(q.i)! >= 4) sims.set(q.i, (sims.get(q.i) || 0) + v.val[j] * q.x);
    }
    [...sims.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .forEach(([i]) => out.push({ kind: "anchor", film: cat.films[i], rating: rated.get(i)! }));
    const toks: { score: number; r: Reason }[] = [];
    for (let j = 0; j < v.tok.length; j++) {
      const t = v.tok[j];
      const type = TYPES[typeOf[t]];
      if (!"dcgk".includes(type) || S.tc[t] < 3) continue;
      if (type === "k" && (S.tc[t] < 5 || SENSITIVE.test(names[t]))) continue;
      const avg = mu + S.ts[t] / S.tc[t];
      if (avg - mu < 0.25) continue;
      toks.push({ score: S.ts[t] / (S.tc[t] + 3), r: { kind: "token", type, name: names[t].slice(2), avg, n: S.tc[t] } });
    }
    toks.sort((a, b) => b.score - a.score).slice(0, 2).forEach((t) => out.push(t.r));
    return out;
  };

  const tokenStats: Model["tokenStats"] = (type, minN) => {
    const out: { name: string; avg: number; n: number }[] = [];
    for (let t = 0; t < ntok; t++) {
      if (TYPES[typeOf[t]] !== type || S.tc[t] < minN) continue;
      out.push({ name: names[t].slice(2), avg: mu + S.ts[t] / S.tc[t], n: S.tc[t] });
    }
    return out.sort((a, b) => b.avg - a.avg);
  };

  return {
    mu,
    rated,
    pr,
    pLike,
    pLove,
    evidence,
    likeCurve,
    loveCurve,
    accuracy,
    similar,
    reasons,
    tokenName: (t) => ({ type: TYPES[typeOf[t]], name: names[t].slice(2) }),
    tokenStats,
  };
}
