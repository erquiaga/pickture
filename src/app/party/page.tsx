"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Shell } from "@/components/ui";
import { TIMES, type TimeKey } from "@/lib/picks";
import { supabase } from "@/lib/supabase";

export default function PartyPage() {
  return (
    <Shell needModel={false}>
      <Party />
    </Shell>
  );
}

type Room = { id: string; code: string; name: string | null; status: string; created_at: string; host_id: string };

function Party() {
  const router = useRouter();
  const [name, setName] = useState("Movie night");
  const [time, setTime] = useState<TimeKey>("two");
  const [code, setCode] = useState("");
  const [rooms, setRooms] = useState<Room[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase()
      .from("rooms")
      .select("id,code,name,status,created_at,host_id")
      .neq("status", "closed")
      .order("created_at", { ascending: false })
      .limit(10)
      .then(({ data }) => setRooms((data as Room[]) || []));
  }, []);

  async function create() {
    setBusy(true);
    setErr(null);
    const { data, error } = await supabase().rpc("create_room", { p_name: name, p_settings: { time } });
    setBusy(false);
    if (error) return setErr(error.message);
    router.push(`/party/${(data as Room).code}`);
  }

  return (
    <main className="page">
      <div className="stack">
        <h1>Party room</h1>
        <p className="muted">Open a room, send the link, and everyone joins from their own phone. Pickture finds a film nobody&apos;s seen that you&apos;d all like.</p>
      </div>

      <section className="card pad stack" style={{ gap: 14 }}>
        <label className="field">
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </label>
        <div className="stack">
          <h2>Time we have</h2>
          <div className="seg">
            {(Object.keys(TIMES) as TimeKey[]).map((k) => (
              <button key={k} aria-pressed={time === k} onClick={() => setTime(k)}>{TIMES[k].label}</button>
            ))}
          </div>
        </div>
        <button className="btn" onClick={create} disabled={busy}>{busy ? "Opening…" : "Open a room"}</button>
      </section>

      <form
        className="card pad stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.trim()) router.push(`/party/${code.trim().toUpperCase()}`);
        }}
      >
        <label className="field">
          Got a code from a friend?
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. K7Q2M" autoCapitalize="characters" maxLength={8} />
        </label>
        <button className="btn secondary">Join</button>
      </form>

      {err && <p className="error">{err}</p>}

      {rooms.length > 0 && (
        <section className="stack">
          <h2>Your rooms</h2>
          <div className="card list">
            {rooms.map((r) => (
              <Link key={r.id} href={`/party/${r.code}`} className="listrow">
                <span className="grow">
                  <b>{r.name || "Movie night"}</b>
                  <br />
                  <span className="tiny muted">{r.code} · {r.status === "done" ? "picked" : "open"}</span>
                </span>
                <span className="muted">›</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
