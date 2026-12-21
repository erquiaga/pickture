// Runs the import + taste model on a real Letterboxd export, outside the browser.
import { readFileSync } from "node:fs";
import { matchExport, readExport } from "../src/lib/letterboxd";
import { train } from "../src/lib/model";

async function main() {
  const zipPath = process.argv[2];
  const g = globalThis as unknown as { fetch: typeof fetch };
  g.fetch = (async (u: string) => ({ ok: true, json: async () => JSON.parse(readFileSync("public" + u, "utf8")) })) as unknown as typeof fetch;
  const { loadCatalog } = await import("../src/lib/catalog");
  let t = Date.now();
  const cat = await loadCatalog();
  console.log("catalog", cat.films.length, Date.now() - t, "ms");
  t = Date.now();
  const file = new File([readFileSync(zipPath)], "export.zip");
  const exp = await readExport([file]);
  const res = matchExport(exp, cat);
  console.log("import", Date.now() - t, "ms", { user: res.username, matched: res.matched, rated: res.ratedCount, unmatched: res.unmatched.length, lists: Object.keys(res.lists) });
  console.log("unmatched sample", res.unmatched.slice(0, 15));
  t = Date.now();
  const ratings = new Map(res.rows.filter((r) => r.rating != null).map((r) => [r.tmdb_id, r.rating!]));
  const m = train(cat, ratings, (s) => console.log(" ", s));
  console.log("train", Date.now() - t, "ms", { mu: m.mu.toFixed(2), accuracy: m.accuracy, like: m.likeCurve });
  const seen = new Set(res.rows.filter((r) => r.watched).map((r) => r.tmdb_id));
  const top = cat.films.filter((f) => !seen.has(f.id) && f.votes > 500).sort((a, b) => m.pr[b.idx] - m.pr[a.idx]).slice(0, 12);
  for (const f of top) console.log(m.pr[f.idx].toFixed(2), Math.round(m.pLike[f.idx] * 100) + "%", f.title, f.year, JSON.stringify(m.reasons(f.idx).map((r) => (r.kind === "anchor" ? r.film.title + " " + r.rating : r.name + " " + r.avg.toFixed(2)))));
}
main();
