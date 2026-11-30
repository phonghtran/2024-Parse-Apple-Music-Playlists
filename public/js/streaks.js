// Data for the Streaks page.
//
// A streak (run) is a song appearing on consecutive weekly playlists, where
// each playlist is at most 21 days after the previous one, the same rule the
// Playlists page uses for drawing threads. Lengths are counted in playlists
// (weeks).

(() => {
  const GAP_DAYS = 21;
  const DAY = 86400000;
  const dateOf = (s) => new Date(s + "T00:00:00Z");
  const fmt = (s, o = { month: "short", day: "numeric", year: "numeric" }) =>
    dateOf(s).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const wk = (n) => `${n} wk${n === 1 ? "" : "s"}`;

  async function load() {
    const { songs, weeks } = await fetch("/api/playlist-weeks").then((r) => r.json());

    const runs = [];
    const open = new Map(); // song -> run still going as of the previous playlist
    weeks.forEach((w, i) => {
      const prev = weeks[i - 1];
      w.index = i;
      w.year = Number(w.date.slice(0, 4));
      w.contiguous = !!prev && (dateOf(w.date) - dateOf(prev.date)) / DAY <= GAP_DAYS;
      const here = new Set(w.songs);
      if (!w.contiguous) open.clear();
      for (const [s, r] of open) if (!here.has(s)) open.delete(s);
      for (const s of w.songs) {
        const r = open.get(s);
        if (r) { r.end = i; r.length++; }
        else { const nr = { song: s, start: i, end: i, length: 1 }; runs.push(nr); open.set(s, nr); }
      }
    });

    const last = weeks.length - 1;
    for (const r of runs) {
      r.live = r.end === last;
      r.startDate = weeks[r.start].date;
      r.endDate = weeks[r.end].date;
      r.startYear = weeks[r.start].year;
    }

    // per song: all runs, and best
    const bySong = new Map();
    for (const r of runs) {
      if (!bySong.has(r.song)) bySong.set(r.song, []);
      bySong.get(r.song).push(r);
    }

    // all-time ranking (ties share a rank)
    const ranked = [...runs].sort((a, b) => b.length - a.length || a.start - b.start);
    let rank = 0, prevLen = null;
    ranked.forEach((r, i) => { if (r.length !== prevLen) { rank = i + 1; prevLen = r.length; } r.rank = rank; });

    const label = (s) => `${songs[s].name} · ${songs[s].artist}`;
    return { songs, weeks, runs, ranked, bySong, last, label };
  }

  let tip;
  function tooltip(html, x, y) {
    if (!tip) { tip = document.createElement("div"); tip.className = "slTip"; document.body.appendChild(tip); }
    if (html === null) { tip.hidden = true; return; }
    tip.innerHTML = html;
    tip.hidden = false;
    let left = x + 16, top = y + 16;
    if (left + tip.offsetWidth > innerWidth - 8) left = x - 16 - tip.offsetWidth;
    if (top + tip.offsetHeight > innerHeight - 8) top = y - 16 - tip.offsetHeight;
    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${Math.max(8, top)}px`;
  }

  window.Streaks = { load, tooltip, esc, fmt, wk, dateOf };
})();
