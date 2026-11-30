// Data and helpers for the Genres page.
//
// 148 genre labels are too many to color, so the streamgraph and family
// charts group them into 8 families (+ Other). Shares are of playlist slots:
// a song on 5 weekly playlists counts 5 times, like the current Genres page.

(() => {
  // Fixed order = color order (validated: muted, colorblind floor with labels).
  const FAMILIES = [
    { key: "pop", label: "Pop", color: "#5d7fc4" },
    { key: "hiphop", label: "Hip-Hop/Rap", color: "#d9895a" },
    { key: "alt", label: "Alternative & Rock", color: "#2a9d8a" },
    { key: "rnb", label: "R&B/Soul", color: "#d0a640" },
    { key: "electronic", label: "Electronic & Dance", color: "#c77aa6" },
    { key: "asian", label: "K-Pop & Asian Pop", color: "#6c9c4f" },
    { key: "latin", label: "Latin", color: "#8a73cf" },
    { key: "country", label: "Country & Folk", color: "#cf6b6b" },
    { key: "other", label: "Other", color: "#a9a7b8" },
  ];
  const NONE = { key: "none", label: "No genre tag", color: "#e2e1ea" };
  const BY_KEY = Object.fromEntries([...FAMILIES, NONE].map((f) => [f.key, f]));

  // Most specific rules first: "K-Pop" before "Pop", "Pop Latino" before "Pop".
  const RULES = [
    ["asian", /k-?\s?pop|j-?pop|j-?rock|mandopop|c-?pop|korean|anime|cantopop/i],
    ["latin", /latin|urbano|reggaeton|salsa|samba|bossa|baile|mexicana|spanish|alternativo|cumbia|bachata/i],
    ["hiphop", /hip|rap|trap|grime|drill/i],
    ["rnb", /r&b|rnb|soul|funk|motown|gospel/i],
    ["electronic", /electr|dance|house|techno|trance|dubstep|edm|garage|breakbeat|bass|downtempo|moombahton|trip-hop|synth|disco|ambient|idm|step/i],
    ["country", /country|folk|bluegrass|americana|singer|acoustic|celtic/i],
    ["alt", /alt|indie|rock|punk|metal|emo|grunge|shoegaze|new wave|blues|hardcore/i],
    ["pop", /pop/i],
  ];

  const familyOf = (genre) => {
    if (!genre) return "none";
    for (const [key, re] of RULES) if (re.test(genre)) return key;
    return "other";
  };

  // A period is a quarter ("2025 Q3") or a year ("2025"). index() puts both on
  // the same quarter-based scale, so "more than 4 apart" means a gap of over a year.
  const GRAIN = {
    quarter: (date) => `${date.slice(0, 4)} Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`,
    year: (date) => date.slice(0, 4),
  };
  const index = (k) => Number(k.slice(0, 4)) * 4 + (k.length > 4 ? Number(k.slice(-1)) - 1 : 0);
  // periods with fewer song slots than this are too small to set a scale or a peak
  const SMALL = 60;

  async function load() {
    const rows = await fetch("/tracks?sort=genresgraph").then((r) => r.json());

    const years = new Map(); // 2025 -> { total, tagged, genres: Map }
    const genreTotals = new Map();
    for (const r of rows) {
      const y = Number(r.playlistName.slice(0, 4));
      if (!years.has(y)) years.set(y, { year: y, total: 0, tagged: 0, genres: new Map() });
      const Y = years.get(y);
      Y.total += r.count;
      if (r.genre) {
        Y.tagged += r.count;
        Y.genres.set(r.genre, (Y.genres.get(r.genre) || 0) + r.count);
        genreTotals.set(r.genre, (genreTotals.get(r.genre) || 0) + r.count);
      }
    }

    return {
      rows,
      periods: periodsBy("quarter", rows),
      periodsBy: (grain) => periodsBy(grain, rows),
      years: [...years.values()].sort((a, b) => a.year - b.year),
      genreTotals,
    };
  }

  // Family counts per period, in order, with one "gap" slot wherever playlists
  // stopped for more than a year (2005-2010), so the gap reads as a break.
  function periodsBy(grain, rows) {
    const keyOf = GRAIN[grain];
    const map = new Map();
    for (const r of rows) {
      const k = keyOf(r.playlistName);
      if (!map.has(k)) map.set(k, { key: k, counts: {}, total: 0, weeks: new Set() });
      const P = map.get(k);
      const fam = familyOf(r.genre);
      P.counts[fam] = (P.counts[fam] || 0) + r.count;
      P.total += r.count;
      P.weeks.add(r.playlistName);
    }

    const sorted = [...map.values()].sort((a, b) => index(a.key) - index(b.key));
    const periods = [];
    sorted.forEach((P, i) => {
      const prev = sorted[i - 1];
      if (prev && index(P.key) - index(prev.key) > 4) {
        // whole calendar years with no playlists
        periods.push({ gap: true, from: prev.key, to: P.key, years: Number(P.key.slice(0, 4)) - Number(prev.key.slice(0, 4)) - 1 });
      }
      const tagged = P.total - (P.counts.none || 0);
      periods.push({
        ...P,
        weeks: P.weeks.size,
        tagged,
        small: P.total < SMALL,
        coverage: P.total ? tagged / P.total : 0,
        share: Object.fromEntries([...FAMILIES, NONE].map((f) => [f.key, P.total ? (P.counts[f.key] || 0) / P.total : 0])),
        taggedShare: Object.fromEntries(FAMILIES.map((f) => [f.key, tagged ? (P.counts[f.key] || 0) / tagged : 0])),
      });
    });
    return periods;
  }

  // ---------- small UI helpers ----------
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pct = (v, digits = 0) => `${(v * 100).toFixed(digits)}%`;

  let tip;
  function tooltip(html, x, y) {
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "glTip";
      document.body.appendChild(tip);
    }
    if (html === null) {
      tip.hidden = true;
      return;
    }
    tip.innerHTML = html;
    tip.hidden = false;
    let left = x + 16, top = y + 16;
    if (left + tip.offsetWidth > innerWidth - 8) left = x - 16 - tip.offsetWidth;
    if (top + tip.offsetHeight > innerHeight - 8) top = y - 16 - tip.offsetHeight;
    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${Math.max(8, top)}px`;
  }

  function header(title, sub) {
    return `
      <div class="glHeader">
        <div>
          <h1>${title}</h1>
          <p class="glSub">${sub}</p>
        </div>
      </div>`;
  }

  function table(columns, rows) {
    return `<details class="glTable"><summary>Show table</summary><div class="glTableWrap"><table>
      <thead><tr>${columns.map((c) => `<th>${c}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${r.map((v) => `<td>${v}</td>`).join("")}</tr>`).join("")}</tbody>
    </table></div></details>`;
  }

  window.Genres = { FAMILIES, NONE, BY_KEY, familyOf, load, tooltip, header, table, esc, pct };
})();
