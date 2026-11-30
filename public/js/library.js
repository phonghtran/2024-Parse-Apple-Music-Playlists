// Shared helpers for the Library pages (Songs, Hot).
// Builds on Streaks.load() (songs, weeks, runs) and Genres.familyOf().

(() => {
  const { dateOf, esc } = Streaks;
  const { FAMILIES, NONE, BY_KEY, familyOf } = Genres;
  const ALL_FAMILIES = [...FAMILIES, NONE];

  const fmtNum = (n) => Number(n || 0).toLocaleString("en-US");
  const fmtShort = (s) =>
    dateOf(s).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

  // accent- and case-insensitive text for search
  const fold = (s) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase();

  const dot = (fam) => `<span class="dot" style="background:${BY_KEY[fam].color}"></span>`;

  // One cell per calendar year from `fromYear` to `toYear`, shaded by how many
  // weeks the song was on a playlist that year. The current year's cell is
  // outlined in the live color when the song is on a streak now.
  function yearCells(runs, weeks, fromYear, toYear, live) {
    const counts = new Map();
    for (const r of runs)
      for (let i = r.start; i <= r.end; i++) {
        const y = Number(weeks[i].date.slice(0, 4));
        counts.set(y, (counts.get(y) || 0) + 1);
      }
    const n = toYear - fromYear + 1, cw = 6, gap = 1, h = 12;
    const cells = [];
    for (let k = 0; k < n; k++) {
      const y = fromYear + k, c = counts.get(y) || 0;
      // 1 week is faint, ~20+ weeks is full strength
      const a = c ? Math.min(1, 0.22 + c / 26) : 0;
      const isLive = live && y === toYear;
      cells.push(
        `<rect x="${k * (cw + gap)}" y="0" width="${cw}" height="${h}" rx="1" fill="${c ? `rgba(93,95,150,${a.toFixed(2)})` : "#efeef5"}"${isLive ? ' stroke="#c9727d" stroke-width="1.5"' : ""}><title>${y}: ${c} ${c === 1 ? "week" : "weeks"}</title></rect>`
      );
    }
    const w = n * (cw + gap) - gap;
    return `<svg class="strip" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Weeks on playlists per year">${cells.join("")}</svg>`;
  }

  // Family filter chips. `counts` maps family key -> count; calls onChange(Set of keys).
  function chips(el, counts, selected, onChange) {
    const render = () => {
      el.innerHTML =
        `<button class="chip${selected.size === 0 ? " on" : ""}" data-k="">All</button>` +
        ALL_FAMILIES.filter((f) => counts[f.key])
          .map(
            (f) =>
              `<button class="chip${selected.has(f.key) ? " on" : ""}" data-k="${f.key}">${dot(f.key)}${esc(f.label)} <span class="n">${fmtNum(counts[f.key])}</span></button>`
          )
          .join("");
    };
    el.addEventListener("click", (e) => {
      const b = e.target.closest(".chip");
      if (!b) return;
      const k = b.dataset.k;
      if (!k) selected.clear();
      else if (selected.has(k)) selected.delete(k);
      else selected.add(k);
      render();
      onChange(selected);
    });
    render();
    return { render };
  }

  // Segmented buttons: <div class="seg" id=..><span>Label</span><div><button data-v=..>..</button></div></div>
  function seg(el, onChange) {
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      el.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      onChange(b.dataset.v);
    });
  }

  // keep sticky table headers under the (wrapping) site nav
  const syncNavHeight = () => {
    const nav = document.getElementById("navPrimary");
    const set = () => document.body.style.setProperty("--navH", nav.offsetHeight + "px");
    set();
    addEventListener("resize", set);
  };

  window.Library = { fmtNum, fmtShort, fold, dot, yearCells, chips, seg, familyOf, syncNavHeight };
})();
