"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Reasons } from "@/components/reasons";
import { Metascore, Poster, Shell, pct } from "@/components/ui";
import { overview } from "@/lib/catalog";
import { useBack } from "@/lib/sticky";
import { useApp, wordsFor } from "@/lib/store";

export default function FilmPage() {
  return (
    <Shell>
      <FilmView />
    </Shell>
  );
}

function FilmView() {
  const { id } = useParams<{ id: string }>();
  const back = useBack("/tonight");
  const app = useApp();
  const film = app.catalog?.byId.get(Number(id));
  const [ov, setOv] = useState("");
  useEffect(() => {
    if (!film) return;
    let live = true;
    setOv("");
    overview(film.id).then((t) => live && setOv(t));
    return () => {
      live = false;
    };
  }, [film]);
  if (!film || !app.model)
    return (
      <main className="page">
        <p>That film isn&apos;t in Pickture&apos;s catalog.</p>
        <button className="btn secondary" onClick={back}>Go back</button>
      </main>
    );

  const m = app.model;
  const mine = app.ratings.get(film.id);
  const fb = app.feedback.get(film.id) || new Set();
  const services = app.profile?.services || [];
  const yours = film.services.filter((s) => services.includes(s));
  const others = film.services.filter((s) => !services.includes(s));
  const rated = mine?.rating != null;

  return (
    <main className="page" style={{ gap: 22 }}>
      <button onClick={back} aria-label="Back" style={{ width: 44, height: 44, marginLeft: -12, background: "none", border: 0, cursor: "pointer" }}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </button>

      <div className="row" style={{ gap: 18, alignItems: "flex-start" }}>
        <Poster film={film} w={120} h={180} />
        <div className="stack" style={{ gap: 6 }}>
          <h1 style={{ fontSize: 24, lineHeight: 1.15 }}>{film.title}</h1>
          <p className="small muted" style={{ lineHeight: 1.5 }}>
            {[film.year, film.runtime ? `${film.runtime} min` : null].filter(Boolean).join(" · ")}
            <br />
            {film.directors.join(", ")}
            <br />
            {film.genres.slice(0, 3).join(", ")}
          </p>
          <Metascore film={film} />
          {rated ? (
            <>
              <p className="big" style={{ marginTop: 8 }}>{mine!.rating}</p>
              <p className="small muted">your rating, &ldquo;{wordsFor(app.profile, mine!.rating!)}&rdquo;</p>
            </>
          ) : (
            <>
              <p className="big" style={{ marginTop: 8 }}>{pct(m.pLike[film.idx])}</p>
              <p className="small muted">chance you&apos;ll like it</p>
            </>
          )}
        </div>
      </div>

      {!rated && (
        <div className="banner" style={{ justifyContent: "flex-start" }}>
          Predicted <b>{m.pr[film.idx].toFixed(1)} stars</b>, &ldquo;{wordsFor(app.profile, m.pr[film.idx])}&rdquo; on your scale
        </div>
      )}

      <section className="stack">
        <h2>{rated ? "Why it's near your taste" : "Why it fits you"}</h2>
        <div style={{ fontSize: 15 }}>
          <Reasons film={film} limit={3} />
        </div>
        {m.evidence[film.idx] < 0.3 && !rated && <p className="small muted">Less sure about this one: you&apos;ve rated few films like it.</p>}
      </section>

      {ov && (
        <section className="stack">
          <h2>About</h2>
          <p style={{ fontSize: 15 }}>{ov}</p>
        </section>
      )}

      <section className="stack">
        <h2>Where to watch (US)</h2>
        <p style={{ fontSize: 15 }}>
          {yours.length ? <b>{yours.join(", ")}</b> : null}
          {yours.length && others.length ? ", also " : null}
          {others.join(", ")}
          {!film.services.length && (film.rent ? "Rent or buy" : "Not streaming right now")}
          {" · "}
          <a href={`https://www.themoviedb.org/movie/${film.id}/watch?locale=US`} target="_blank" rel="noreferrer">See options</a>
        </p>
      </section>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
        <button className="btn secondary small" aria-pressed={fb.has("seen")} onClick={() => app.setFeedback(film.id, "seen", !fb.has("seen"))}>
          {fb.has("seen") ? "✓ Already seen" : "Already seen"}
        </button>
        <button className="btn secondary small" aria-pressed={fb.has("not_for_me")} onClick={() => app.setFeedback(film.id, "not_for_me", !fb.has("not_for_me"))}>
          {fb.has("not_for_me") ? "✓ Not for me" : "Not for me"}
        </button>
        <Link className="btn secondary small" href={`/map/${film.id}`} onClick={() => app.setFeedback(film.id, "more_like", true)}>
          More like this
        </Link>
        <a className="btn small" href={`https://letterboxd.com/tmdb/${film.id}/`} target="_blank" rel="noreferrer">
          Log on Letterboxd ↗
        </a>
      </div>
    </main>
  );
}
