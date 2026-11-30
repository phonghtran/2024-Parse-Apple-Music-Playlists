// Fill in missing release years from MusicBrainz (https://musicbrainz.org).
//
// For every song with no year in the tracks table, search MusicBrainz by
// artist + title and take the earliest "first-release-date" among confident
// matches. Results (hits and misses) are cached in the releaseYears table, so
// re-running only looks up songs not tried before. Then tracks.year is filled
// from the cache.
//
// Usage:
//   node scripts/lookup-release-years.js            look up everything not yet tried
//   node scripts/lookup-release-years.js --limit 20 look up at most 20 songs
//   node scripts/lookup-release-years.js --retry    also retry earlier misses
//   node scripts/lookup-release-years.js --apply    only copy cached years into tracks
//
// MusicBrainz allows about 1 request per second; this stays under that.

const path = require("path");
const sqlite3 = require("sqlite3");
const { RELEASE_YEARS_SCHEMA } = require("../handlers/track.fields.js");

const DB_PATH = path.join(__dirname, "..", "database.db");
const USER_AGENT = "PersonalMusicExplorer/1.0 (release-year lookup)";
const MIN_INTERVAL_MS = 1100;
const MIN_SCORE = 85;

const args = process.argv.slice(2);
const LIMIT = args.includes("--limit") ? Number(args[args.indexOf("--limit") + 1]) : Infinity;
const RETRY = args.includes("--retry");
const APPLY_ONLY = args.includes("--apply");

const db = new sqlite3.Database(DB_PATH);
const run = (sql, p = []) =>
  new Promise((res, rej) => db.run(sql, p, function (e) { e ? rej(e) : res(this); }));
const all = (sql, p = []) =>
  new Promise((res, rej) => db.all(sql, p, (e, rows) => (e ? rej(e) : res(rows))));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- normalizing ----------

const fold = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\$/g, "s")
    .replace(/&/g, " and ");

const key = (s) => fold(s).replace(/^the\s+/, "").replace(/[^a-z0-9]/g, "");

// Title without featuring credits, edit/version notes, or leading track numbers.
const cleanTitle = (t) =>
  String(t || "")
    .replace(/^\s*\d{1,2}\s*[-.]\s+/, "")
    .replace(/\s*[([](feat|ft|featuring|with)\.?\s[^)\]]*[)\]]/gi, "")
    .replace(/\s*[([][^)\]]*\b(edit|version|remaster(ed)?|explicit|clean|mono|stereo|single|album|bonus)\b[^)\]]*[)\]]/gi, "")
    .replace(/\s+(feat|ft|featuring)\.?\s.*$/i, "")
    .trim();

// Main artist: the part before featuring credits or collaborators.
const mainArtist = (a) =>
  String(a || "")
    .split(/\s+(?:feat\.?|ft\.?|featuring|with|x|vs\.?)\s+|\s*[,;&]\s*|\s+and\s+/i)[0]
    .trim();

const lucene = (s) => s.replace(/([+\-!(){}[\]^"~*?:\\/]|&&|\|\|)/g, "\\$1");

// ---------- MusicBrainz ----------

let lastRequest = 0;
async function mb(query) {
  const wait = lastRequest + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await sleep(wait);

  const url = `https://musicbrainz.org/ws/2/recording?fmt=json&limit=25&query=${encodeURIComponent(query)}`;
  // MusicBrainz returns 503 both for our rate and when it's busy overall
  // (x-ratelimit-zone: global), so be patient and honor Retry-After.
  for (let attempt = 0; attempt < 12; attempt++) {
    lastRequest = Date.now();
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
    if (res.ok) return (await res.json()).recordings || [];
    if (res.status === 503 || res.status === 429) {
      const retryAfter = Number(res.headers.get("retry-after")) || 1;
      await sleep(Math.min(15000, retryAfter * 1000 + 1000 * attempt));
      continue;
    }
    throw new Error(`MusicBrainz ${res.status}`);
  }
  throw new Error("MusicBrainz kept rate limiting");
}

const creditKey = (rec) =>
  (rec["artist-credit"] || []).map((c) => key(c.name) + " " + key(c.artist?.name)).join(" ");

// Earliest year among confident matches, never later than when it was first played.
function pick(recordings, title, artist, firstPlayedYear) {
  const tKey = key(cleanTitle(title));
  const aKey = key(mainArtist(artist));
  if (!tKey || !aKey) return null;

  let best = null;
  for (const r of recordings) {
    if ((r.score || 0) < MIN_SCORE) continue;
    if (key(cleanTitle(r.title)) !== tKey) continue;
    if (!creditKey(r).includes(aKey)) continue;
    const y = Number(String(r["first-release-date"] || "").slice(0, 4));
    if (!y || y < 1900 || y > firstPlayedYear) continue;
    if (!best || y < best.year) {
      best = {
        year: y,
        mbid: r.id,
        score: r.score,
        matchedTitle: r.title,
        matchedArtist: (r["artist-credit"] || []).map((c) => c.name).join(", "),
      };
    }
  }
  return best;
}

async function lookup(song) {
  const title = cleanTitle(song.name);
  const artist = mainArtist(song.artist);
  if (!title || !artist) return null;

  const firstPlayedYear = Number(song.firstPlayed.slice(0, 4));

  // exact phrase first, then a looser search for slightly different spellings
  const strict = await mb(`recording:"${lucene(title)}" AND artist:"${lucene(artist)}"`);
  const hit = pick(strict, song.name, song.artist, firstPlayedYear);
  if (hit) return hit;

  const loose = await mb(`recording:(${lucene(title)}) AND artist:(${lucene(artist)})`);
  return pick(loose, song.name, song.artist, firstPlayedYear);
}

// ---------- main ----------

async function applyToTracks() {
  const r = await run(
    `UPDATE tracks SET year = (SELECT year FROM releaseYears r WHERE r.pairedName = tracks.pairedName)
     WHERE year IS NULL
       AND pairedName IN (SELECT pairedName FROM releaseYears WHERE year IS NOT NULL)`
  );
  console.log(`Filled ${r.changes} track rows from the cache.`);
}

async function main() {
  await run(RELEASE_YEARS_SCHEMA);

  if (APPLY_ONLY) return applyToTracks();

  const songs = await all(
    `SELECT pairedName, MIN(artist) AS artist, MIN(name) AS name, MIN(playlistName) AS firstPlayed
     FROM tracks
     GROUP BY pairedName
     HAVING SUM(year IS NOT NULL) = 0
       AND pairedName NOT IN (SELECT pairedName FROM releaseYears ${RETRY ? "WHERE year IS NOT NULL" : ""})
     ORDER BY firstPlayed`
  );

  const todo = songs.slice(0, LIMIT);
  console.log(`${songs.length} songs need a year; looking up ${todo.length}. ~${Math.ceil((todo.length * 1.6) / 60)} min.`);

  let found = 0;
  for (let i = 0; i < todo.length; i++) {
    const s = todo[i];
    let hit = null;
    try {
      hit = await lookup(s);
    } catch (err) {
      console.error(`  ! ${s.artist} - ${s.name}: ${err.message}`);
      continue; // not cached, so it's retried next run
    }
    if (hit) found++;
    await run(
      `INSERT OR REPLACE INTO releaseYears (pairedName, year, source, mbid, score, matchedTitle, matchedArtist, lookedUpAt)
       VALUES (?, ?, 'musicbrainz', ?, ?, ?, ?, ?)`,
      [s.pairedName, hit?.year ?? null, hit?.mbid ?? null, hit?.score ?? null, hit?.matchedTitle ?? null, hit?.matchedArtist ?? null, new Date().toISOString()]
    );
    if ((i + 1) % 25 === 0 || i === todo.length - 1) {
      console.log(`  ${i + 1}/${todo.length} done, ${found} found`);
    }
  }

  await applyToTracks();
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.close());
