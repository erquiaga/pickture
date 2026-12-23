"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Shell } from "@/components/ui";
import { type ImportResult, matchExport, readExport } from "@/lib/letterboxd";
import { useBack } from "@/lib/sticky";
import { useApp } from "@/lib/store";

function afterUpload() {
  try {
    const p = sessionStorage.getItem("pickture-after");
    sessionStorage.removeItem("pickture-after");
    if (p && p.startsWith("/") && !p.startsWith("//")) return p;
  } catch {
    /* private mode */
  }
  return "/tonight";
}

const SERVICES = ["Netflix", "Max", "Hulu", "Prime Video", "Disney+", "Apple TV+", "Peacock", "Paramount+", "Criterion Channel", "MUBI", "Tubi", "Kanopy"];

export default function Onboarding() {
  return (
    <Shell tabs={false} needModel={false}>
      <Upload />
    </Shell>
  );
}

function Upload() {
  const app = useApp();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<"pick" | "working" | "done" | "services">("pick");
  const [status, setStatus] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<ImportResult | null>(null);
  const [services, setServices] = useState<string[]>(app.profile?.services || []);
  const returning = !!app.profile?.last_upload_at;
  const back = useBack("/you");

  async function onFiles(list: File[]) {
    if (!list.length || !app.catalog) return;
    setErr(null);
    setStage("working");
    try {
      setStatus("Reading your export");
      const exp = await readExport(list);
      if (!exp.csv["watched.csv"] && !exp.csv["ratings.csv"]) throw new Error("That doesn't look like a Letterboxd export. Choose the .zip from letterboxd.com/settings/data.");
      setStatus("Matching your films");
      const r = matchExport(exp, app.catalog);
      setStatus(`Saving ${r.matched.toLocaleString()} films to your account`);
      await app.saveImport(r);
      setRes(r);
      setStage("done");
    } catch (e) {
      setErr((e as Error).message || "Something went wrong reading that file.");
      setStage("pick");
    }
  }

  if (stage === "working")
    return (
      <div className="center" role="status">
        <div className="spinner" />
        <p className="muted">{status}…</p>
      </div>
    );

  if (stage === "done" && res)
    return (
      <main className="page plain" style={{ paddingTop: 56 }}>
        <h1>{returning ? "Updated" : "Got it"}</h1>
        <div className="card pad stack" style={{ gap: 12 }}>
          <p className="big">{res.ratedCount.toLocaleString()}</p>
          <p className="muted">ratings read, from {res.matched.toLocaleString()} films{res.username ? ` on @${res.username}` : ""}.</p>
          {res.unmatched.length > 0 && (
            <p className="small muted">
              {res.unmatched.length} entries couldn&apos;t be matched, mostly TV, shorts or very new releases. They&apos;re skipped.
            </p>
          )}
        </div>
        <p className="small muted">
          Pickture keeps each film&apos;s rating, heart and watchlist status on your account. It doesn&apos;t keep your reviews or diary notes.
        </p>
        {returning ? (
          <button className="btn" onClick={() => router.replace("/tonight")}>Back to Tonight</button>
        ) : (
          <button className="btn" onClick={() => setStage("services")}>Continue</button>
        )}
      </main>
    );

  if (stage === "services")
    return (
      <main className="page plain" style={{ paddingTop: 56 }}>
        <div className="stack">
          <h1>What do you stream on?</h1>
          <p className="muted">Optional. Picks can then stick to these with one tap. Skip it if you watch everywhere.</p>
        </div>
        <div className="row" style={{ flexWrap: "wrap" }}>
          {SERVICES.map((s) => (
            <button
              key={s}
              className="chip"
              aria-pressed={services.includes(s)}
              onClick={() => setServices(services.includes(s) ? services.filter((x) => x !== s) : [...services, s])}
            >
              {s}
            </button>
          ))}
        </div>
        <button
          className="btn"
          onClick={async () => {
            // saving services is optional; never strand someone here if it fails
            if (services.length) await app.updateProfile({ services }).catch(() => undefined);
            router.replace(afterUpload());
          }}
        >
          {services.length ? "Save and continue" : "Skip"}
        </button>
      </main>
    );

  return (
    <main className="page plain" style={{ paddingTop: 48 }}>
      <div className="stack" style={{ gap: 8 }}>
        <h1>{returning ? "Upload a fresh export" : "Bring your Letterboxd"}</h1>
        <p className="muted">
          {returning
            ? "This adds anything you've logged since last time and keeps all your settings."
            : "One upload teaches Pickture your taste. After that, it keeps up with what you log."}
        </p>
      </div>
      <ol className="steps">
        <li><b className="n">1</b><p>Open <a href="https://letterboxd.com/settings/data/" target="_blank" rel="noopener" style={{ color: "var(--accent)", fontWeight: 600 }}>Letterboxd › Settings › Data</a> in your browser (not the Letterboxd app) and log in if asked</p></li>
        <li><b className="n">2</b><p>Tap <b>Export your data</b>. The zip saves to your downloads (the Files app on iPhone)</p></li>
        <li><b className="n">3</b><p>Come back here and choose it below</p></li>
      </ol>
      <button className="drop" onClick={() => input.current?.click()} disabled={!app.catalog}>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" aria-hidden="true">
          <path d="M12 15V4M7.5 8.5L12 4l4.5 4.5" />
          <path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" />
        </svg>
        <b>{app.catalog ? "Choose your export" : "Loading the film catalog…"}</b>
        <span className="small muted">The .zip file, or all the .csv files if your iPhone unzipped it</span>
      </button>
      <input ref={input} type="file" accept=".zip,.csv,application/zip,text/csv" multiple hidden onChange={(e) => { const files = [...(e.target.files || [])]; e.target.value = ""; onFiles(files); }} />
      {err && <p className="error">{err}</p>}
      <p className="small muted">Your file is read on your device. Only your film ratings, hearts and watchlist are saved to your account.</p>
      {returning && (
        <button className="btn secondary" onClick={back}>Cancel</button>
      )}
    </main>
  );
}
