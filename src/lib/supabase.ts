import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// The publishable key is meant to be public: row-level security in the database
// decides what each signed-in person can read or write.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://davvyfsfxeltywziaglu.supabase.co";
const key =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_Ysp6Y1EENgvYYCpQpfbDDg_Q3V-foBF";

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }
  return client;
}

export type Profile = {
  id: string;
  display_name: string | null;
  letterboxd_username: string | null;
  rating_words: Record<string, string>;
  services: string[];
  taste: Record<string, unknown> | null;
  last_upload_at: string | null;
  last_sync_at: string | null;
};

export type RatingRow = {
  tmdb_id: number;
  rating: number | null;
  liked: boolean;
  watched: boolean;
  on_watchlist: boolean;
  watched_date: string | null;
  source?: "zip" | "feed";
};

export type FeedbackKind = "seen" | "not_for_me" | "more_like";

/** Reads every row of a table for the signed-in user, past the 1,000-row page limit. */
export async function selectAll<T>(table: string, columns: string): Promise<T[]> {
  const out: T[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase().from(table).select(columns).range(from, from + page - 1);
    if (error) throw error;
    out.push(...((data as T[]) || []));
    if (!data || data.length < page) break;
  }
  return out;
}
