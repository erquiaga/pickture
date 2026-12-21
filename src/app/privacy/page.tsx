import Link from "next/link";

export const metadata = { title: "Privacy · Pickture" };

export default function Privacy() {
  return (
    <main className="page plain" style={{ paddingTop: 48, gap: 18, lineHeight: 1.55 }}>
      <Link href="/" style={{ textDecoration: "none", color: "inherit" }}>
        <h1 style={{ fontSize: 28 }}>Pickture</h1>
      </Link>
      <h2 style={{ fontSize: 20 }}>Privacy</h2>
      <p>Pickture is a small movie recommender for friends. Here is everything it keeps and why.</p>
      <p><strong>Your account.</strong> Your email, first name and password (stored securely by Supabase, our database host). If you sign in with Google, we receive only your name and email address from Google.</p>
      <p><strong>Your Letterboxd data.</strong> From the export you upload, we keep the films you watched, your star ratings, likes, watch dates, watchlist and list names. Reviews and diary notes are never stored. Pickture also reads your public Letterboxd RSS feed to pick up new ratings.</p>
      <p><strong>Your choices in Pickture.</strong> Buttons like Already seen and Not for me, your streaming services, and past picks, so recommendations improve.</p>
      <p><strong>Party rooms.</strong> People in a room you join can see your first name and what kind of film you picked. Your ratings are never shown to them.</p>
      <p><strong>What we never do.</strong> Sell your data, show ads, or share it with anyone else. Recommendations are worked out in your own browser.</p>
      <p><strong>Deleting.</strong> Ask the person who invited you, or email the site owner, and your account and all its data will be deleted.</p>
      <p className="small muted">Film data from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
    </main>
  );
}
