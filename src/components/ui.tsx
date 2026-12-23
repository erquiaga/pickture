"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { type Film, posterUrl } from "@/lib/catalog";
import { useApp } from "@/lib/store";

const TINTS = ["#8c9a8b", "#c9bfae", "#3e4a52", "#b7afa2", "#6f7d6e", "#4f5b63", "#a39e93"];

export function Poster({ film, w, h, label = true }: { film: Film; w: number; h: number; label?: boolean }) {
  const src = posterUrl(film, w > 150 ? "w342" : "w185");
  return (
    <div className="poster" style={{ width: w, height: h, background: TINTS[film.id % TINTS.length] }} aria-hidden="true">
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          // if TMDB's image fails, fall back to the tinted block instead of a broken-image icon
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      ) : label ? (
        <span>{film.title}</span>
      ) : null}
    </div>
  );
}

export const pct = (p: number) => `${Math.round(p * 100)}%`;

export function meta(f: Film, bits: ("year" | "director" | "runtime")[] = ["year", "director", "runtime"]) {
  const out: string[] = [];
  if (bits.includes("year") && f.year) out.push(String(f.year));
  if (bits.includes("director") && f.directors[0]) out.push(f.directors[0]);
  if (bits.includes("runtime") && f.runtime) out.push(`${f.runtime} min`);
  return out.join(" · ");
}

/** Critics' score, shown for information only; it never changes a pick. */
export function Metascore({ film, label = true }: { film: Film; label?: boolean }) {
  if (film.mc == null) return null;
  const bg = film.mc >= 61 ? "#5c9a4f" : film.mc >= 40 ? "#d9a62e" : "#c8553d";
  return (
    <span title={`Metacritic ${film.mc}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, verticalAlign: "middle" }}>
      <span style={{ background: bg, color: "#fff", fontWeight: 700, fontSize: 12, minWidth: 24, height: 20, borderRadius: 4, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 4px" }}>{film.mc}</span>
      {label && <span className="tiny muted">Metacritic</span>}
    </span>
  );
}

const ICONS: Record<string, ReactNode> = {
  tonight: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  explore: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </>
  ),
  party: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.3c2.1.7 3.5 2.8 3.5 5.7" />
    </>
  ),
  you: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
    </>
  ),
};

export function TabBar() {
  const path = usePathname();
  const tabs = [
    ["tonight", "/tonight", "Tonight"],
    ["explore", "/explore", "Explore"],
    ["party", "/party", "Party"],
    ["you", "/you", "You"],
  ] as const;
  return (
    <div className="tabbar">
      <nav aria-label="Main">
        {tabs.map(([k, href, label]) => (
          <Link key={k} href={href} aria-current={path.startsWith(href) ? "page" : undefined}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              {ICONS[k]}
            </svg>
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function Loading({ text }: { text: string }) {
  return (
    <div className="center" role="status">
      <div className="spinner" />
      <p className="muted">{text}</p>
    </div>
  );
}

/** Wraps every signed-in screen: waits for sign-in and data, sends new people to the upload step. */
export function Shell({ children, tabs = true, needModel = true }: { children: ReactNode; tabs?: boolean; needModel?: boolean }) {
  const app = useApp();
  const router = useRouter();
  const path = usePathname();
  const signedOut = app.ready && !app.session;
  const needsUpload = !!app.catalog && !app.step && app.profile && !app.profile.last_upload_at && app.ratings.size === 0;
  useEffect(() => {
    if (signedOut) router.replace(`/login?next=${encodeURIComponent(path)}`);
    else if (needsUpload && path !== "/onboarding") {
      try {
        sessionStorage.setItem("pickture-after", path);
      } catch {
        /* private mode */
      }
      router.replace("/onboarding");
    }
  }, [signedOut, needsUpload, path, router]);

  let body: ReactNode = children;
  if (app.error) body = <div className="center"><p className="error">{app.error}</p><button className="btn secondary small" onClick={() => location.reload()}>Try again</button></div>;
  else if (!app.ready || signedOut) body = <Loading text="Opening Pickture" />;
  else if (needModel && (!app.catalog || !app.profile || (app.ratings.size > 0 && !app.model) || app.step))
    body = <Loading text={app.step || "Loading your films"} />;
  return (
    <>
      {body}
      {tabs && app.session && <TabBar />}
    </>
  );
}
