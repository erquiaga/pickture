import { readFileSync } from "node:fs";
import { matchExport, readExport } from "../src/lib/letterboxd";
import { train } from "../src/lib/model";
import { becauseRows, groupPick, parseScores, partyScores, tonight } from "../src/lib/picks";

async function main() {
  const g = globalThis as unknown as { fetch: typeof fetch };
  g.fetch = (async (u: string) => ({ ok: true, json: async () => JSON.parse(readFileSync("public" + u, "utf8")) })) as unknown as typeof fetch;
  const { loadCatalog } = await import("../src/lib/catalog");
  const cat = await loadCatalog();
  const res = matchExport(await readExport([new File([readFileSync(process.argv[2])], "e.zip")]), cat);
  const model = train(cat, new Map(res.rows.filter((r) => r.rating != null).map((r) => [r.tmdb_id, r.rating!])));
  const seen = new Set(res.rows.filter((r) => r.watched).map((r) => r.tmdb_id));
  const watchlist = new Set(res.rows.filter((r) => r.on_watchlist).map((r) => r.tmdb_id));
  const ctx = { cat, model, seen, watchlist, moreLike: [] };
  const show = (f: any) => (f ? `${f.title} (${f.year}, ${f.runtime}m) ${Math.round(model.pLike[f.idx] * 100)}%` : "none");
  for (const mood of [null, "tense", "funny", "cozy", "moving", "weird"] as const) {
    for (const time of ["any", "short"] as const) {
      const t = tonight(ctx, { mood, time });
      console.log(`${mood || "no mood"} / ${time}: TOP ${show(t.top)} | SAFE ${show(t.safe)} | WILD ${show(t.wild)}  [${t.count}]`);
    }
  }
  let t0 = Date.now();
  const rows = becauseRows(ctx, {});
  console.log("rows", Date.now() - t0, "ms");
  rows.forEach((r) => console.log(" because", r.anchor.title, "->", r.films.slice(0, 4).map((f) => f.title).join(", ")));
  t0 = Date.now();
  const s = partyScores(ctx, { mood: "funny", time: "two" });
  console.log("party scores", s.length, "chars", Date.now() - t0, "ms");
  const me = parseScores(s);
  // a pretend friend who loves comedies
  const friend = new Map([...me].map(([id, p]) => [id, cat.byId.get(id)!.genres.includes("Comedy") ? Math.min(0.95, p + 0.2) : p * 0.6]));
  console.log("group", groupPick([{ name: "Juan", scores: me }, { name: "Sam", scores: friend }], 3).map((r) => cat.byId.get(r.id)!.title + " " + r.each.map((x) => Math.round(x * 100)).join("/")));
}
main();
