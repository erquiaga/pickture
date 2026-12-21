"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Loading } from "@/components/ui";
import { useApp } from "@/lib/store";

export default function Home() {
  const { ready, session } = useApp();
  const router = useRouter();
  useEffect(() => {
    if (session) router.replace("/tonight");
  }, [session, router]);
  if (!ready || session) return <Loading text="Opening Pickture" />;
  return (
    <main className="page plain" style={{ minHeight: "100dvh", justifyContent: "space-between", paddingTop: 96 }}>
      <div className="stack" style={{ gap: 16 }}>
        <h1 style={{ fontSize: 40 }}>Pickture</h1>
        <p className="muted" style={{ fontSize: 18 }}>
          Films you&apos;ll actually like, picked from your Letterboxd ratings. Tap what kind of film you want, get three picks, each with its chance you&apos;ll love it.
        </p>
      </div>
      <div className="stack" style={{ gap: 12 }}>
        <Link className="btn" href="/login?mode=signup">Get started</Link>
        <Link className="btn secondary" href="/login">Log in</Link>
        <p className="tiny muted" style={{ textAlign: "center", marginTop: 8 }}>
          Not affiliated with Letterboxd. Film data from TMDB.
        </p>
      </div>
    </main>
  );
}
