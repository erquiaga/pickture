"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Loading, Poster, Shell, meta, pct } from "@/components/ui";
import { describe, PickRows } from "@/components/pickrows";
import { type FeelKey, groupPick, type KindKey, parseScores, partyScores, TIMES, type TimeKey } from "@/lib/picks";
import { useApp } from "@/lib/store";
import { supabase } from "@/lib/supabase";

export default function RoomPage() {
  return (
    <Shell>
      <Room />
    </Shell>
  );
}

type RoomRow = { id: string; code: string; host_id: string; name: string | null; settings: { time?: TimeKey }; status: string; results: Result[] | null };
type Member = { user_id: string; display_name: string | null; mood: { kind?: KindKey | null; feel?: FeelKey | null } | null; ready: boolean; scores: string | null };
type Result = { id: number; each: { name: string; p: number }[]; min: number };

function Room() {
  const { code } = useParams<{ code: string }>();
  const app = useApp();
  const uid = app.session?.user.id;
  const [room, setRoom] = useState<RoomRow | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [kind, setKind] = useState<KindKey | null>(null);
  const [feel, setFeel] = useState<FeelKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [err2, setErr2] = useState<string | null>(null);

  const load = useCallback(async (roomId: string) => {
    const sb = supabase();
    const [r, m] = await Promise.all([
      sb.from("rooms").select("id,code,host_id,name,settings,status,results").eq("id", roomId).single(),
      sb.from("room_members").select("user_id,display_name,mood,ready,scores").eq("room_id", roomId).order("joined_at"),
    ]);
    if (r.data) setRoom(r.data as RoomRow);
    if (m.data) setMembers(m.data as Member[]);
  }, []);

  useEffect(() => {
    let channel: ReturnType<ReturnType<typeof supabase>["channel"]> | null = null;
    let live = true;
    (async () => {
      const sb = supabase();
      const { data: roomId, error } = await sb.rpc("join_room", { p_code: code });
      if (error) {
        setErr(error.message.includes("full") ? "This room is full." : "That room doesn't exist or has closed.");
        return;
      }
      if (!live) return;
      await load(roomId as string);
      channel = sb
        .channel(`room-${roomId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "room_members", filter: `room_id=eq.${roomId}` }, () => load(roomId as string))
        .on("postgres_changes", { event: "*", schema: "public", table: "rooms", filter: `id=eq.${roomId}` }, () => load(roomId as string))
        .subscribe();
    })();
    return () => {
      live = false;
      if (channel) supabase().removeChannel(channel);
    };
  }, [code, load]);

  if (err) return <main className="page"><h1>Party room</h1><p className="error">{err}</p><Link href="/party" className="btn secondary">Back</Link></main>;
  if (!room || !uid) return <Loading text="Joining the room" />;

  const me = members.find((m) => m.user_id === uid);
  const isHost = room.host_id === uid;
  const ready = members.filter((m) => m.ready && m.scores);
  const time = room.settings?.time || "any";
  const link = typeof location !== "undefined" ? `${location.origin}/party/${room.code}` : "";
  const cat = app.catalog;

  async function setReady(on: boolean) {
    const ctx = app.pickContext();
    if (!ctx || !uid || !room) return;
    const scores = on ? partyScores(ctx, { kind, feel, time }) : null;
    const { error } = await supabase().from("room_members").update({ mood: { kind, feel }, ready: on, scores }).eq("room_id", room.id).eq("user_id", uid);
    if (error) setErr2("Couldn't reach the room. Check your connection and try again.");
    else {
      setErr2(null);
      load(room.id);
    }
  }

  async function pick() {
    if (!room) return;
    const res = groupPick(ready.map((m) => ({ name: m.display_name || "Someone", scores: parseScores(m.scores) })), 5);
    const results: Result[] = res.map((r) => ({ id: r.id, min: r.min, each: ready.map((m, i) => ({ name: m.display_name || "Someone", p: r.each[i] })) }));
    const { error } = await supabase().from("rooms").update({ results, status: "done" }).eq("id", room.id);
    if (error) setErr2("Couldn't save the pick. Try again.");
    else load(room.id);
  }

  async function reopen() {
    if (!room) return;
    const { error } = await supabase().from("rooms").update({ results: null, status: "open" }).eq("id", room.id);
    if (!error) load(room.id);
  }

  async function share() {
    const text = `Join my Pickture movie night: ${link}`;
    try {
      if (navigator.share) await navigator.share({ title: "Pickture movie night", text, url: link });
      else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      }
    } catch {
      /* closed the share sheet */
    }
  }

  return (
    <main className="page">
      <header className="stack" style={{ gap: 4 }}>
        <p className="small muted">{isHost ? "Hosted by you" : `Hosted by ${members.find((m) => m.user_id === room.host_id)?.display_name || "a friend"}`} · {TIMES[time].label}</p>
        <h1>{room.name || "Movie night"}</h1>
      </header>

      <div className="card pad between">
        <div>
          <p className="tiny muted">Invite code</p>
          <p style={{ fontWeight: 700, fontSize: 20, letterSpacing: "0.08em" }}>{room.code}</p>
        </div>
        <button className="btn secondary small" onClick={share}>{copied ? "Link copied" : "Share link"}</button>
      </div>

      {room.status === "done" && room.results ? (
        <section className="stack" style={{ gap: 12 }}>
          <h2>The pick</h2>
          {room.results.length === 0 && <p className="muted">No film suits everyone. Try a different kind or feel.</p>}
          {room.results.map((r, i) => {
            const f = cat?.byId.get(r.id);
            if (!f) return null;
            return (
              <Link key={r.id} href={`/film/${f.id}`} className="card pad row" style={{ gap: 14, textDecoration: "none", color: "inherit", alignItems: "flex-start" }}>
                <Poster film={f} w={i === 0 ? 80 : 48} h={i === 0 ? 120 : 72} />
                <div className="stack" style={{ gap: 4 }}>
                  {i === 0 && <p className="tiny" style={{ fontWeight: 600, color: "var(--accent)" }}>Top pick for the group</p>}
                  <b style={{ fontSize: i === 0 ? 19 : 15 }}>{f.title}</b>
                  <p className="tiny muted">{meta(f)}</p>
                  <p className="small">{r.each.map((e) => `${e.name} ${pct(e.p)}`).join(" · ")}</p>
                </div>
              </Link>
            );
          })}
          {isHost && <button className="btn secondary" onClick={reopen}>Pick again</button>}
        </section>
      ) : (
        <>
          <section className="stack">
            <h2>In the room · {ready.length} of {members.length} ready</h2>
            <div className="card list">
              {members.map((m) => (
                <div key={m.user_id} className="listrow">
                  <span style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--accent-soft)", color: "var(--accent-ink)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600 }} aria-hidden="true">
                    {(m.display_name || "?").slice(0, 1).toUpperCase()}
                  </span>
                  <span className="grow">
                    <b>{m.display_name || "Someone"}{m.user_id === uid ? " (you)" : ""}</b>
                    <br />
                    <span className="tiny muted">{m.ready ? describe(m.mood?.kind, m.mood?.feel) : "Choosing…"}</span>
                  </span>
                  <span className="small" style={{ fontWeight: 600, color: m.ready ? "var(--accent)" : "var(--mute)" }}>{m.ready ? "Ready" : "Waiting"}</span>
                </div>
              ))}
            </div>
          </section>

          {me && !me.ready && (
            <>
              <PickRows kind={kind} feel={feel} onKind={setKind} onFeel={setFeel} />
              <button className="btn" onClick={() => setReady(true)} disabled={!app.model}>{kind || feel ? `I'm ready: ${describe(kind, feel)}` : "I'm ready, anything goes"}</button>
            </>
          )}
          {me?.ready && (
            <button
              className="btn secondary"
              onClick={() => {
                setKind(me.mood?.kind ?? null);
                setFeel(me.mood?.feel ?? null);
                setReady(false);
              }}
            >
              Change my pick
            </button>
          )}

          {isHost ? (
            <button className="btn" onClick={pick} disabled={ready.length < 2}>
              {ready.length < 2 ? "Needs at least 2 people ready" : `Pick for us (${ready.length} ready)`}
            </button>
          ) : (
            <p className="small muted" style={{ textAlign: "center" }}>The host picks once everyone&apos;s ready.</p>
          )}
        </>
      )}
      {err2 && <p className="error">{err2}</p>}
    </main>
  );
}
