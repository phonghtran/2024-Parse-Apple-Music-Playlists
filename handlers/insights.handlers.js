// Listening-history analyses: song age, new vs. repeat, and this week in past years.
// Playlist names are dates (YYYY-MM-DD), one playlist per week.

const { db } = require("./db.handlers.js");

const all = (sql, params = []) =>
  new Promise((resolve, reject) =>
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)))
  );

const quantile = (sorted, q) => {
  if (sorted.length === 0) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
};

const fail = (res, err) => {
  console.error(err);
  res.status(500).json({ error: err.message });
};

// ******************************************
// How old is the music: age = playlist year - release year.
// Each song counts once per calendar year (so a 10-week streak doesn't outweigh
// a one-off). Songs tagged with a release year after the playlist date
// (remasters, bad tags) are excluded and counted separately.
// ******************************************
const getMusicAge = async (req, res) => {
  try {
    const rows = await all(
      "SELECT playlistName, artist, name, year, pairedName FROM tracks ORDER BY playlistName"
    );

    const years = {};
    for (const r of rows) {
      const py = Number(r.playlistName.slice(0, 4));
      const y = (years[py] ||= { songs: new Map() });
      // keep the earliest week each song appeared that year
      if (!y.songs.has(r.pairedName)) y.songs.set(r.pairedName, r);
    }

    const allAges = [];
    let excludedFuture = 0;
    const byYear = [];

    for (const py of Object.keys(years).map(Number).sort((a, b) => a - b)) {
      const songs = [...years[py].songs.values()];
      const dated = [];
      for (const s of songs) {
        if (!s.year) continue;
        const age = py - s.year;
        if (age < 0) {
          excludedFuture++;
          continue;
        }
        dated.push({ ...s, age });
      }

      const ages = dated.map((d) => d.age).sort((a, b) => a - b);
      allAges.push(...ages);

      const oldest = dated
        .sort((a, b) => b.age - a.age || a.playlistName.localeCompare(b.playlistName))
        .slice(0, 5)
        .map(({ artist, name, year, age, playlistName }) => ({
          artist,
          name,
          year,
          age,
          firstPlayed: playlistName,
        }));

      byYear.push({
        year: py,
        songs: songs.length,
        withYear: ages.length,
        coverage: songs.length ? ages.length / songs.length : 0,
        median: quantile(ages, 0.5),
        p25: quantile(ages, 0.25),
        p75: quantile(ages, 0.75),
        // released the same year or the year before
        newReleaseShare: ages.length ? ages.filter((a) => a <= 1).length / ages.length : null,
        buckets: {
          new: ages.filter((a) => a <= 1).length,
          recent: ages.filter((a) => a >= 2 && a <= 5).length,
          older: ages.filter((a) => a >= 6 && a <= 15).length,
          classic: ages.filter((a) => a >= 16).length,
        },
        oldest,
      });
    }

    allAges.sort((a, b) => a - b);

    const [{ lookedUp }] = await all(
      `SELECT COUNT(*) AS lookedUp FROM releaseYears
       WHERE year IS NOT NULL AND pairedName IN (SELECT pairedName FROM tracks)`
    );

    // Each song once, all time, by release year. If a song's tag changed over
    // time, use the earliest year (later ones are usually remasters). Songs
    // tagged later than their first playlist are left out, as above.
    const songs = new Map();
    for (const r of rows) {
      let s = songs.get(r.pairedName);
      if (!s) {
        s = { artist: r.artist, name: r.name, year: null, firstPlayed: r.playlistName, weeks: 0 };
        songs.set(r.pairedName, s);
      }
      s.weeks++;
      if (r.year && (s.year === null || r.year < s.year)) s.year = r.year;
    }

    const release = {};
    let songsWithYear = 0;
    for (const s of songs.values()) {
      if (!s.year) continue;
      const firstYear = Number(s.firstPlayed.slice(0, 4));
      if (s.year > firstYear) continue;
      songsWithYear++;
      const b = (release[s.year] ||= { year: s.year, songs: 0, caughtNew: 0, list: [] });
      b.songs++;
      if (firstYear - s.year <= 1) b.caughtNew++;
      b.list.push(s);
    }

    const byReleaseYear = Object.values(release)
      .sort((a, b) => a.year - b.year)
      .map(({ list, ...b }) => ({
        ...b,
        top: list
          .sort((a, b) => b.weeks - a.weeks || a.firstPlayed.localeCompare(b.firstPlayed))
          .slice(0, 3)
          .map(({ artist, name, weeks }) => ({ artist, name, weeks })),
      }));

    res.json({
      byReleaseYear,
      releaseTotals: { songs: songs.size, songsWithYear },
      byYear,
      overall: {
        median: quantile(allAges, 0.5),
        newReleaseShare: allAges.length ? allAges.filter((a) => a <= 1).length / allAges.length : null,
        songYears: allAges.length,
        lookedUp,
        excludedFuture,
      },
    });
  } catch (err) {
    fail(res, err);
  }
};

// ******************************************
// New vs. repeat.
// Per year: distinct songs, split into first-ever appearances vs. songs
// already heard in an earlier year.
// Per week: songs never on any earlier playlist, for the most/least
// adventurous weeks.
// ******************************************
const getDiscovery = async (req, res) => {
  try {
    const rows = await all(
      "SELECT playlistName, artist, name, pairedName FROM tracks ORDER BY playlistName, trackPosition"
    );

    const seen = new Set();
    const seenArtists = new Set();
    const weeks = [];
    const years = {};
    let week = null;

    for (const r of rows) {
      if (!week || week.playlistName !== r.playlistName) {
        week = { playlistName: r.playlistName, total: 0, newSongs: 0, songs: new Set() };
        weeks.push(week);
      }
      // a song listed twice in one week counts once
      if (week.songs.has(r.pairedName)) continue;
      week.songs.add(r.pairedName);
      week.total++;

      const py = Number(r.playlistName.slice(0, 4));
      const y = (years[py] ||= { songs: new Set(), newSongs: 0, newArtists: 0, weeks: new Set() });
      y.weeks.add(r.playlistName);

      const isNew = !seen.has(r.pairedName);
      if (isNew) {
        seen.add(r.pairedName);
        week.newSongs++;
        y.newSongs++;
      }
      y.songs.add(r.pairedName);

      const artistKey = (r.artist || "").toLowerCase().trim();
      if (artistKey && !seenArtists.has(artistKey)) {
        seenArtists.add(artistKey);
        y.newArtists++;
      }
    }

    const byYear = Object.keys(years)
      .map(Number)
      .sort((a, b) => a - b)
      .map((py) => {
        const y = years[py];
        const distinct = y.songs.size;
        return {
          year: py,
          weeks: y.weeks.size,
          songs: distinct,
          newSongs: y.newSongs,
          repeatSongs: distinct - y.newSongs,
          newShare: distinct ? y.newSongs / distinct : null,
          newArtists: y.newArtists,
        };
      });

    const firstYear = byYear.length ? byYear[0].year : null;
    // skip the first year: every song is new by definition
    const ranked = weeks
      .filter((w) => w.total >= 8 && Number(w.playlistName.slice(0, 4)) !== firstYear)
      .map(({ playlistName, total, newSongs }) => ({
        playlistName,
        total,
        newSongs,
        newShare: newSongs / total,
      }));

    const mostAdventurous = [...ranked]
      .sort((a, b) => b.newShare - a.newShare || b.newSongs - a.newSongs)
      .slice(0, 8);
    const mostFamiliar = [...ranked]
      .sort((a, b) => a.newShare - b.newShare || b.total - a.total)
      .slice(0, 8);

    res.json({
      byYear,
      firstYear,
      totals: { songs: seen.size, artists: seenArtists.size, weeks: weeks.length },
      mostAdventurous,
      mostFamiliar,
    });
  } catch (err) {
    fail(res, err);
  }
};

// ******************************************
// This week, years ago: for each earlier year, the playlist closest to the
// same calendar date (within 3 days, since playlists are weekly).
// ******************************************
const DAY = 24 * 60 * 60 * 1000;
const parseDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return isNaN(d) ? null : d;
};
const fmt = (d) => d.toISOString().slice(0, 10);

const getYearsAgo = async (req, res) => {
  try {
    const now = new Date();
    const target =
      parseDate(req.query.date) ||
      new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));

    const names = (
      await all("SELECT DISTINCT playlistName FROM tracks ORDER BY playlistName")
    ).map((r) => r.playlistName);

    const matches = [];
    const firstYear = Number(names[0].slice(0, 4));
    for (let y = target.getUTCFullYear() - 1; y >= firstYear; y--) {
      const sameDay = new Date(Date.UTC(y, target.getUTCMonth(), target.getUTCDate()));
      let best = null;
      for (const n of names) {
        const diff = Math.round((parseDate(n) - sameDay) / DAY);
        if (Math.abs(diff) <= 3 && (!best || Math.abs(diff) < Math.abs(best.diff))) {
          best = { playlistName: n, diff };
        }
      }
      if (best) matches.push({ yearsAgo: target.getUTCFullYear() - y, ...best });
    }

    const tracks = matches.length
      ? await all(
          `SELECT playlistName, trackPosition, artist, name, genre, year FROM tracks
           WHERE playlistName IN (${matches.map(() => "?").join(",")})
           ORDER BY playlistName, trackPosition`,
          matches.map((m) => m.playlistName)
        )
      : [];

    res.json({
      date: fmt(target),
      years: matches.map((m) => ({
        ...m,
        tracks: tracks
          .filter((t) => t.playlistName === m.playlistName)
          .map(({ artist, name, genre, year }) => ({ artist, name, genre, year })),
      })),
    });
  } catch (err) {
    fail(res, err);
  }
};

// ******************************************
// Every weekly playlist, compactly: each song once, and each week as a list
// of song indexes in track order. Oldest week first.
// ******************************************
const getPlaylistWeeks = async (req, res) => {
  try {
    const rows = await all(
      "SELECT playlistName, pairedName, artist, name, genre, year, playcount FROM tracks ORDER BY playlistName, trackPosition"
    );

    const songs = [];
    const index = new Map();
    const weeks = [];
    let week = null;

    for (const r of rows) {
      let i = index.get(r.pairedName);
      if (i === undefined) {
        i = songs.length;
        index.set(r.pairedName, i);
        songs.push({ artist: r.artist, name: r.name, genre: r.genre, year: r.year, plays: 0 });
      }
      // play counts are cumulative snapshots, so the largest one is the latest total
      if (r.playcount > songs[i].plays) songs[i].plays = r.playcount;
      if (!week || week.date !== r.playlistName) {
        week = { date: r.playlistName, songs: [] };
        weeks.push(week);
      }
      if (!week.songs.includes(i)) week.songs.push(i);
    }

    res.json({ songs, weeks });
  } catch (err) {
    fail(res, err);
  }
};

module.exports = { getMusicAge, getDiscovery, getYearsAgo, getPlaylistWeeks };
