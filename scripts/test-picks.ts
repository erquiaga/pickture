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
  const combos: [any, any, any][] = [
    [null, null, "any"], ["thriller", null, "any"], ["thriller", null, "short"], ["crime", "dark", "any"], ["horror", null, "any"],
    ["comedy", null, "any"], ["comedy", "mindbending", "any"], ["action", null, "any"], ["action", "fast", "two"], ["drama", "feelgood", "any"],
    ["scifi", "mindbending", "any"], ["romance", null, "any"], ["animation", null, "any"], [null, "feelgood", "short"], [null, "dark", "any"],
    [null, "mindbending", "any"], [null, "fast", "any"],
  ];
  for (const [kind, feel, time] of combos) {
    const t = tonight(ctx, { kind, feel, time });
    console.log(`${kind || "-"} + ${feel || "-"} / ${time}: ${show(t.top)} | ${show(t.safe)} | ${show(t.wild)}  [${t.count}]`);
  }
  let t0 = Date.now();
  const rows = becauseRows(ctx, {});
  console.log("rows", Date.now() - t0, "ms");
  rows.forEach((r) => console.log(" because", r.anchor.title, "->", r.films.slice(0, 4).map((f) => f.title).join(", ")));
  t0 = Date.now();
  const s = partyScores(ctx, { kind: "comedy", time: "two" });
  console.log("party scores", s.length, "chars", Date.now() - t0, "ms");
  const me = parseScores(s);
  // a pretend friend who loves comedies
  const friend = new Map([...me].map(([id, p]) => [id, cat.byId.get(id)!.genres.includes("Comedy") ? Math.min(0.95, p + 0.2) : p * 0.6]));
  console.log("group", groupPick([{ name: "Juan", scores: me }, { name: "Sam", scores: friend }], 3).map((r) => cat.byId.get(r.id)!.title + " " + r.each.map((x) => Math.round(x * 100)).join("/")));
}
main();
