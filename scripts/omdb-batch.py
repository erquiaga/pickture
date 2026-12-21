"""Fetch Metacritic scores from OMDb in daily batches (the free key allows 1,000 lookups a day).

Usage: OMDB_KEY_FILE=/path/to/key python3 scripts/omdb-batch.py [count]

data/imdb.json        [tmdb_id, imdb_id] pairs, most-watched films first
data/omdb-cache.json  tmdb_id -> Metascore (null when OMDb has none); lets a batch resume
public/catalog/scores.json  tmdb_id -> Metascore, only films that have one (what the site loads)
"""
import json, os, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

KEY = open(os.environ["OMDB_KEY_FILE"]).read().strip()
N = int(sys.argv[1]) if len(sys.argv) > 1 else 990
pairs = json.load(open("data/imdb.json"))
cache = json.load(open("data/omdb-cache.json"))
todo = [p for p in pairs if str(p[0]) not in cache][:N]
stop = False


def get(p):
    global stop
    if stop:
        return None
    url = "https://www.omdbapi.com/?" + urllib.parse.urlencode({"i": p[1], "apikey": KEY})
    d = None
    for k in range(3):
        try:
            d = json.load(urllib.request.urlopen(url, timeout=20))
            break
        except Exception:
            time.sleep(1 + k)
    if not d:
        return None
    if d.get("Response") == "False":
        if "limit" in (d.get("Error") or "").lower():
            stop = True
            return None
        return (p[0], None)
    mc = None
    for r in d.get("Ratings", []):
        if r["Source"] == "Metacritic":
            mc = int(r["Value"].split("/")[0])
    if mc is None and (d.get("Metascore") or "N/A") != "N/A":
        mc = int(d["Metascore"])
    return (p[0], mc)


got = 0
with ThreadPoolExecutor(8) as ex:
    for res in ex.map(get, todo):
        if res:
            cache[str(res[0])] = res[1]
            got += 1
json.dump(cache, open("data/omdb-cache.json", "w"), separators=(",", ":"))
scores = {k: v for k, v in cache.items() if v is not None}
json.dump(scores, open("public/catalog/scores.json", "w"), separators=(",", ":"))
left = sum(1 for p in pairs if str(p[0]) not in cache)
print(f"fetched {got}{' (daily limit hit)' if stop else ''} | {len(scores)} films have a Metascore | {left} still to check")
