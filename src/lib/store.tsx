"use client";

import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { type Catalog, loadCatalog } from "./catalog";
import type { FeedItem, ImportResult } from "./letterboxd";
import { type Model, train } from "./model";
import type { Context as PickContext } from "./picks";
import { type FeedbackKind, type Profile, type RatingRow, selectAll, supabase } from "./supabase";

type Prediction = { tmdb_id: number; like_prob: number; context: string; shown_at: string; actual_rating: number | null };

type State = {
  ready: boolean; // auth checked
  session: Session | null;
  profile: Profile | null;
  ratings: Map<number, RatingRow>;
  feedback: Map<number, Set<FeedbackKind>>;
  predictions: Prediction[];
  catalog: Catalog | null;
  model: Model | null;
  step: string | null; // what's loading right now
  error: string | null;
  sync: { status: "idle" | "syncing" | "done" | "failed"; added: number; gap: boolean };
};

type Actions = {
  signOut: () => Promise<void>;
  updateProfile: (patch: Partial<Profile>) => Promise<void>;
  saveImport: (res: ImportResult) => Promise<void>;
  setFeedback: (tmdbId: number, kind: FeedbackKind, on: boolean) => Promise<void>;
  logPicks: (films: { id: number; p: number; r: number }[], context: "tonight" | "party" | "film" | "explore") => void;
  pickContext: () => PickContext | null;
  syncNow: () => Promise<void>;
};

const Ctx = createContext<(State & Actions) | null>(null);

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside provider");
  return v;
}

const emptySync = { status: "idle" as const, added: 0, gap: false };

export function AppProvider({ children }: { children: ReactNode }) {
  const [s, set] = useState<State>({
    ready: false,
    session: null,
    profile: null,
    ratings: new Map(),
    feedback: new Map(),
    predictions: [],
    catalog: null,
    model: null,
    step: null,
    error: null,
    sync: emptySync,
  });
  const patch = useCallback((p: Partial<State>) => set((o) => ({ ...o, ...p })), []);
  const synced = useRef(false);
  const lastSync = useRef(0);
  const ratingsKey = useRef("");

  // auth
  useEffect(() => {
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => patch({ session: data.session, ready: true }));
    const { data } = sb.auth.onAuthStateChange((_e, session) => patch({ session }));
    return () => data.subscription.unsubscribe();
  }, [patch]);

  // load the person's data once signed in
  const uid = s.session?.user.id;
  useEffect(() => {
    if (!uid) {
      patch({ profile: null, ratings: new Map(), feedback: new Map(), predictions: [], model: null });
      synced.current = false;
      return;
    }
    let live = true;
    (async () => {
      try {
        patch({ step: "Loading your films", error: null });
        const sb = supabase();
        const [prof, rows, fb, preds, cat] = await Promise.all([
          sb.from("profiles").select("*").eq("id", uid).maybeSingle(),
          selectAll<RatingRow>("ratings", "tmdb_id,rating,liked,watched,on_watchlist,watched_date,source"),
          selectAll<{ tmdb_id: number; kind: FeedbackKind }>("feedback", "tmdb_id,kind"),
          selectAll<Prediction>("predictions", "tmdb_id,like_prob,context,shown_at,actual_rating"),
          loadCatalog(),
        ]);
        if (!live) return;
        const feedback = new Map<number, Set<FeedbackKind>>();
        fb.forEach((r) => {
          if (!feedback.has(r.tmdb_id)) feedback.set(r.tmdb_id, new Set());
          feedback.get(r.tmdb_id)!.add(r.kind);
        });
        patch({
          profile: (prof.data as Profile) || null,
          ratings: new Map(rows.map((r) => [r.tmdb_id, r])),
          feedback,
          predictions: preds,
          catalog: cat,
          step: null,
        });
      } catch (e) {
        if (live) patch({ error: (e as Error).message || "Something went wrong loading your data", step: null });
      }
    })();
    return () => {
      live = false;
    };
  }, [uid, patch]);

  // (re)train whenever the ratings change
  useEffect(() => {
    if (!s.catalog) return;
    const rated = [...s.ratings.values()].filter((r) => r.rating != null).map((r) => ({ tmdb_id: r.tmdb_id, rating: r.rating! }));
    // "Not for me" teaches the model too: it counts like a 2-star rating, unless you've really rated the film
    s.feedback.forEach((k, id) => {
      if (k.has("not_for_me") && s.ratings.get(id)?.rating == null) rated.push({ tmdb_id: id, rating: 2 });
    });
    const key = rated.length + ":" + rated.reduce((a, r) => (a * 31 + r.tmdb_id * 7 + r.rating * 2) % 1e9, 7);
    if (key === ratingsKey.current && s.model) return;
    ratingsKey.current = key;
    if (!rated.length) {
      patch({ model: null });
      return;
    }
    // The first time, show "Reading your taste". After that, retrain quietly in the background:
    // the screen you're on keeps the old model until the new one is ready.
    const first = !s.model;
    if (first) patch({ step: "Reading your taste" });
    const t = setTimeout(() => {
      const model = train(s.catalog!, new Map(rated.map((r) => [r.tmdb_id, r.rating])));
      patch(first ? { model, step: null } : { model });
    }, first ? 30 : 250);
    return () => clearTimeout(t);
  }, [s.catalog, s.ratings, s.feedback, s.model, patch]);

  const resolvePredictions = useCallback(async (items: { tmdb_id: number; rating: number | null }[]) => {
    const rated = items.filter((i) => i.rating != null);
    if (!rated.length) return;
    const sb = supabase();
    const open = new Set(s.predictions.filter((p) => p.actual_rating == null).map((p) => p.tmdb_id));
    const hits = rated.filter((r) => open.has(r.tmdb_id));
    await Promise.all(
      hits.map((r) =>
        sb.from("predictions").update({ actual_rating: r.rating, resolved_at: new Date().toISOString() }).eq("tmdb_id", r.tmdb_id).is("actual_rating", null),
      ),
    );
    if (hits.length) {
      const by = new Map(hits.map((h) => [h.tmdb_id, h.rating]));
      set((o) => ({ ...o, predictions: o.predictions.map((p) => (p.actual_rating == null && by.has(p.tmdb_id) ? { ...p, actual_rating: by.get(p.tmdb_id)! } : p)) }));
    }
  }, [s.predictions]);

  const syncNow = useCallback(async () => {
    const user = s.profile?.letterboxd_username;
    if (!user || !uid) return;
    patch({ sync: { ...emptySync, status: "syncing" } });
    try {
      const res = await fetch(`/api/feed?u=${encodeURIComponent(user)}`);
      if (!res.ok) throw new Error("feed");
      const { items } = (await res.json()) as { items: FeedItem[] };
      const known = s.ratings;
      const fresh: RatingRow[] = [];
      for (const it of items) {
        const old = known.get(it.tmdb_id);
        if (old && old.watched && (it.rating == null || old.rating === it.rating) && (!it.liked || old.liked)) continue;
        fresh.push({
          tmdb_id: it.tmdb_id,
          rating: it.rating ?? old?.rating ?? null,
          liked: it.liked || !!old?.liked,
          watched: true,
          on_watchlist: false,
          watched_date: it.watched_date || old?.watched_date || null,
          source: "feed",
        });
      }
      if (fresh.length) {
        const { error } = await supabase().from("ratings").upsert(fresh.map((r) => ({ ...r, user_id: uid, updated_at: new Date().toISOString() })));
        if (error) throw error;
        set((o) => {
          const m = new Map(o.ratings);
          fresh.forEach((r) => m.set(r.tmdb_id, r));
          return { ...o, ratings: m };
        });
        await resolvePredictions(fresh);
      }
      // A full feed where none of the films were already known means some may have slipped past
      const filmItems = items.length;
      const gap = known.size > 0 && filmItems >= 8 && items.every((it) => !known.get(it.tmdb_id)?.watched);
      const at = new Date().toISOString();
      await supabase().from("profiles").update({ last_sync_at: at }).eq("id", uid);
      lastSync.current = Date.now();
      set((o) => ({ ...o, sync: { status: "done", added: fresh.length, gap }, profile: o.profile ? { ...o.profile, last_sync_at: at } : o.profile }));
    } catch {
      patch({ sync: { status: "failed", added: 0, gap: false } });
    }
  }, [s.profile, s.ratings, uid, patch, resolvePredictions]);

  // quiet sync once per visit
  useEffect(() => {
    if (synced.current || !s.profile?.letterboxd_username || !s.catalog || !s.ratings.size) return;
    synced.current = true;
    syncNow();
  }, [s.profile, s.catalog, s.ratings, syncNow]);

  // ...and again when you come back to Pickture (say, after logging a film on Letterboxd)
  const syncRef = useRef(syncNow);
  syncRef.current = syncNow;
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState !== "visible" || !synced.current) return;
      if (Date.now() - lastSync.current < 60_000) return;
      lastSync.current = Date.now();
      syncRef.current();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);

  const actions: Actions = useMemo(
    () => ({
      signOut: async () => {
        await supabase().auth.signOut();
        // forget remembered filters and scroll spots, so the next person starts fresh
        try {
          Object.keys(sessionStorage).filter((k) => k.startsWith("pickture:")).forEach((k) => sessionStorage.removeItem(k));
        } catch {
          /* ignore */
        }
      },
      updateProfile: async (p) => {
        if (!uid) return;
        const { error } = await supabase().from("profiles").update({ ...p, updated_at: new Date().toISOString() }).eq("id", uid);
        if (error) throw error;
        set((o) => ({ ...o, profile: o.profile ? { ...o.profile, ...p } : o.profile }));
      },
      saveImport: async (res) => {
        if (!uid) return;
        const sb = supabase();
        const now = new Date().toISOString();
        const rows = res.rows.map((r) => ({ ...r, user_id: uid, updated_at: now }));
        for (let i = 0; i < rows.length; i += 500) {
          const { error } = await sb.from("ratings").upsert(rows.slice(i, i + 500));
          if (error) throw error;
        }
        const taste = { ...(s.profile?.taste || {}), lists: res.lists };
        const profilePatch: Partial<Profile> = { taste, last_upload_at: now };
        if (res.username) profilePatch.letterboxd_username = res.username;
        await sb.from("profiles").update(profilePatch).eq("id", uid);
        set((o) => {
          const m = new Map(o.ratings);
          res.rows.forEach((r) => m.set(r.tmdb_id, { ...m.get(r.tmdb_id), ...r }));
          return { ...o, ratings: m, profile: o.profile ? { ...o.profile, ...profilePatch } : o.profile };
        });
        await resolvePredictions(res.rows);
        synced.current = false;
      },
      setFeedback: async (tmdbId, kind, on) => {
        if (!uid) return;
        set((o) => {
          const m = new Map(o.feedback);
          const k = new Set(m.get(tmdbId) || []);
          if (on) k.add(kind);
          else k.delete(kind);
          m.set(tmdbId, k);
          return { ...o, feedback: m };
        });
        const sb = supabase();
        const { error } = on
          ? await sb.from("feedback").upsert({ user_id: uid, tmdb_id: tmdbId, kind })
          : await sb.from("feedback").delete().eq("tmdb_id", tmdbId).eq("kind", kind);
        if (error) {
          // put it back the way it was, so the screen matches what's saved
          set((o) => {
            const m = new Map(o.feedback);
            const k = new Set(m.get(tmdbId) || []);
            if (on) k.delete(kind);
            else k.add(kind);
            m.set(tmdbId, k);
            return { ...o, feedback: m };
          });
        }
      },
      logPicks: (films, context) => {
        if (!uid) return;
        const today = new Date().toDateString();
        const already = new Set(s.predictions.filter((p) => p.context === context && new Date(p.shown_at).toDateString() === today).map((p) => p.tmdb_id));
        const rows = films.filter((f) => !already.has(f.id)).map((f) => ({ user_id: uid, tmdb_id: f.id, like_prob: Math.round(f.p * 1000) / 1000, predicted_rating: Math.round(f.r * 100) / 100, context }));
        if (!rows.length) return;
        set((o) => ({ ...o, predictions: [...o.predictions, ...rows.map((r) => ({ tmdb_id: r.tmdb_id, like_prob: r.like_prob, context, shown_at: new Date().toISOString(), actual_rating: null }))] }));
        supabase().from("predictions").insert(rows).then(() => undefined);
      },
      pickContext: () => {
        if (!s.catalog || !s.model) return null;
        const seen = new Set<number>();
        const watchlist = new Set<number>();
        s.ratings.forEach((r) => {
          if (r.watched) seen.add(r.tmdb_id);
          else if (r.on_watchlist) watchlist.add(r.tmdb_id);
        });
        const moreLike: number[] = [];
        s.feedback.forEach((k, id) => {
          if (k.has("seen") || k.has("not_for_me")) seen.add(id);
          if (k.has("more_like")) {
            const f = s.catalog!.byId.get(id);
            if (f) moreLike.push(f.idx);
          }
        });
        return { cat: s.catalog, model: s.model, seen, watchlist, moreLike };
      },
      syncNow,
    }),
    [uid, s.profile, s.predictions, s.catalog, s.model, s.ratings, s.feedback, syncNow, resolvePredictions],
  );

  return <Ctx.Provider value={{ ...s, ...actions }}>{children}</Ctx.Provider>;
}

export const DEFAULT_WORDS: Record<string, string> = {
  "0.5": "unwatchable",
  "1": "unwatchable",
  "1.5": "really bad",
  "2": "bad",
  "2.5": "mid",
  "3": "fine",
  "3.5": "good",
  "4": "great",
  "4.5": "really great",
  "5": "loved it",
};

export function wordsFor(profile: Profile | null, rating: number): string {
  const r = Math.max(0.5, Math.min(5, Math.round(rating * 2) / 2));
  const k = String(r);
  return (profile?.rating_words || {})[k] || DEFAULT_WORDS[k];
}
