import JSZip from "jszip";
import Papa from "papaparse";
import { type Catalog, normTitle } from "./catalog";
import type { RatingRow } from "./supabase";

type Row = Record<string, string>;

export type ImportResult = {
  username: string | null;
  rows: RatingRow[];
  matched: number;
  unmatched: string[];
  ratedCount: number;
  lists: Record<string, number[]>;
};

function parseCsv(text: string): Row[] {
  const out = Papa.parse<Row>(text, { header: true, skipEmptyLines: true });
  return out.data;
}

/** Turns a path inside the export into a key: "ratings.csv", "likes/films.csv" or "lists/<name>.csv". */
function keyFor(path: string): string | null {
  const parts = path.toLowerCase().split("/").filter(Boolean);
  if (parts.some((p) => p === "deleted" || p === "orphaned" || p === "__macosx")) return null;
  const base = parts[parts.length - 1];
  if (!base || !base.endsWith(".csv") || base.startsWith("._")) return null;
  const parent = parts[parts.length - 2];
  if (parent === "likes") return `likes/${base}`;
  if (parent === "lists") return `lists/${base}`;
  return base;
}

/** Reads a Letterboxd export from a .zip, or from the loose .csv files of an unzipped export. */
export async function readExport(files: File[]): Promise<{ csv: Record<string, Row[]>; lists: Record<string, Row[]> }> {
  const texts: Record<string, string> = {};
  for (const file of files) {
    if (/\.zip$/i.test(file.name)) {
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      for (const e of Object.values(zip.files)) {
        const k = !e.dir && keyFor(e.name);
        if (k) texts[k] = await e.async("string");
      }
    } else {
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const k = keyFor(rel);
      if (k) texts[k] = await file.text();
    }
  }
  const csv: Record<string, Row[]> = {};
  const lists: Record<string, Row[]> = {};
  for (const [name, text] of Object.entries(texts)) {
    if (name.startsWith("lists/")) {
      // A list file starts with a few lines about the list, then a table that begins "Position,"
      const at = text.search(/^Position,/m);
      if (at >= 0) lists[name.slice(6, -4)] = parseCsv(text.slice(at));
    } else {
      csv[name] = parseCsv(text);
    }
  }
  return { csv, lists };
}

export function matchExport(
  { csv, lists }: { csv: Record<string, Row[]>; lists: Record<string, Row[]> },
  cat: Catalog,
): ImportResult {
  const index = new Map<string, number[]>();
  for (const f of cat.films) {
    for (const t of [f.title, f.orig]) {
      if (!t) continue;
      const k = normTitle(t);
      const arr = index.get(k) || [];
      arr.push(f.idx);
      index.set(k, arr);
    }
  }
  const find = (name: string, year: string): number | null => {
    const cands = index.get(normTitle(name || ""));
    if (!cands) return null;
    const y = parseInt(year, 10);
    const best = (list: number[]) => list.sort((a, b) => cat.films[b].votes - cat.films[a].votes)[0];
    if (!y) return cat.films[best(cands.slice())].id;
    for (const tol of [0, 1, 2]) {
      const hit = cands.filter((i) => Math.abs(cat.films[i].year - y) <= tol);
      if (hit.length) return cat.films[best(hit)].id;
    }
    return null;
  };

  const rows = new Map<number, RatingRow>();
  const unmatched = new Set<string>();
  const get = (r: Row): RatingRow | null => {
    const id = find(r["Name"], r["Year"]);
    if (id == null) {
      if (r["Name"]) unmatched.add(`${r["Name"]} (${r["Year"]})`);
      return null;
    }
    let row = rows.get(id);
    if (!row) {
      row = { tmdb_id: id, rating: null, liked: false, watched: false, on_watchlist: false, watched_date: null, source: "zip" };
      rows.set(id, row);
    }
    return row;
  };

  for (const r of csv["watched.csv"] || []) {
    const row = get(r);
    if (row) {
      row.watched = true;
      row.watched_date = row.watched_date || r["Date"] || null;
    }
  }
  for (const r of csv["ratings.csv"] || []) {
    const row = get(r);
    const rating = parseFloat(r["Rating"]);
    if (row && rating >= 0.5) {
      row.rating = Math.min(5, Math.round(rating * 2) / 2);
      row.watched = true;
    }
  }
  for (const r of csv["likes/films.csv"] || []) {
    const row = get(r);
    if (row) row.liked = true;
  }
  // Diary dates are the most precise "watched on" dates
  for (const r of csv["diary.csv"] || []) {
    const row = get(r);
    if (row && r["Watched Date"]) {
      row.watched = true;
      if (!row.watched_date || r["Watched Date"] > row.watched_date) row.watched_date = r["Watched Date"];
    }
  }
  for (const r of csv["watchlist.csv"] || []) {
    const row = get(r);
    if (row && !row.watched) row.on_watchlist = true;
  }

  // Your own lists become mood presets: name -> film ids
  const listIds: Record<string, number[]> = {};
  for (const [name, items] of Object.entries(lists)) {
    const ids = items.map((r) => find(r["Name"], r["Year"])).filter((x): x is number => x != null);
    if (ids.length >= 3) listIds[name] = ids.slice(0, 200);
  }

  const profile = (csv["profile.csv"] || [])[0];
  const out = [...rows.values()];
  return {
    username: profile?.["Username"] || null,
    rows: out,
    matched: out.length,
    unmatched: [...unmatched],
    ratedCount: out.filter((r) => r.rating != null).length,
    lists: listIds,
  };
}

export type FeedItem = {
  tmdb_id: number;
  rating: number | null;
  liked: boolean;
  watched_date: string | null;
  rewatch: boolean;
  title: string;
};
