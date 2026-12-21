# Pickture

Films you'll actually like, picked from your Letterboxd ratings.

- **Tonight**: tap a mood and how much time you have, get a top pick, a safe bet and a wildcard, each with its chance you'll like it.
- **Explore**: "Because you loved…" rows, the full ranked list with filters, your own Letterboxd lists as presets.
- **More like this**: a focus map of the closest films to any film.
- **Party room**: open a room, share the link, and Pickture finds a film nobody's seen that everyone would like.

## How it works

- Next.js on Vercel, Supabase for accounts and data (row-level security: everyone only sees their own rows).
- The film catalog (~21,600 films from TMDB) ships as static files in `public/catalog`.
- Your Letterboxd export is read in your browser. Each film's rating, heart and watchlist status is saved to your account; reviews and diary notes are not.
- The taste model (`src/lib/model.ts`) runs in the browser: a ridge regression over what you've rated, trained on held-out features, with a logistic curve turning predicted stars into a chance you'll rate it 3.5+.
- New ratings sync from your public Letterboxd RSS feed when you open the app.

## Develop

```
npm install
npm run dev
```

Environment (optional; the defaults point at the Pickture Supabase project):

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
```

`npx tsx scripts/test-model.ts <letterboxd-export.zip>` runs the import and model outside the browser.

Film data from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB. Not affiliated with Letterboxd.
