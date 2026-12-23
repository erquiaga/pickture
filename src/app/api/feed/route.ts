import { NextResponse } from "next/server";

// Reads a member's public Letterboxd RSS feed (their latest diary entries) when they open Pickture.
// Only runs when a signed-in person's app asks for their own username; nothing is fetched in the background.

export const revalidate = 0;

function tag(xml: string, name: string): string | null {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, "").trim() : null;
}

export async function GET(req: Request) {
  const u = new URL(req.url).searchParams.get("u") || "";
  if (!/^[A-Za-z0-9_]{1,40}$/.test(u)) return NextResponse.json({ error: "bad username" }, { status: 400 });
  let res: Response;
  try {
    res = await fetch(`https://letterboxd.com/${u}/rss/`, {
      headers: { "User-Agent": "Pickture/0.1 (personal film picker; reads one member's own feed on request)" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return NextResponse.json({ error: "feed unreachable" }, { status: 502 });
  }
  if (!res.ok) return NextResponse.json({ error: "feed unavailable", status: res.status }, { status: 502 });
  const xml = await res.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
    .map((m) => m[1])
    .map((it) => {
      const id = Number(tag(it, "tmdb:movieId"));
      if (!id) return null; // lists and reviews of non-films
      const r = tag(it, "letterboxd:memberRating");
      return {
        tmdb_id: id,
        rating: r ? Math.round(parseFloat(r) * 2) / 2 : null,
        liked: tag(it, "letterboxd:memberLike") === "Yes",
        watched_date: tag(it, "letterboxd:watchedDate"),
        rewatch: tag(it, "letterboxd:rewatch") === "Yes",
        title: tag(it, "letterboxd:filmTitle") || "",
      };
    })
    .filter(Boolean);
  return NextResponse.json({ items }, { headers: { "Cache-Control": "private, max-age=60" } });
}
