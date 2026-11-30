// Small SVG chart helpers for the insights pages. No dependencies.
//
// stackedColumns(el, opts) draws one column per category (year), stacked by series.
//   opts.categories  every x slot, in order (include empty years so gaps show)
//   opts.rows        { [category]: { [seriesKey]: number } }; missing = no data
//   opts.series      [{ key, label, color }] bottom to top
//   opts.percent     true -> each column is normalized to 100%
//   opts.emptyLabel  (category) => label for a run of empty slots, e.g. "No playlists"
//   opts.tooltip     (category, row) => HTML string
//   opts.ariaLabel   summary for screen readers
//
// Also renders a legend above and a "Show table" view below.

(() => {
const SVG_NS = "http://www.w3.org/2000/svg";

const svgEl = (tag, attrs = {}, parent) => {
  const el = document.createElementNS(SVG_NS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(el);
  return el;
};

const niceMax = (v) => {
  if (v <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * pow;
};

const fmtNum = (n) => n.toLocaleString("en-US");
const fmtPct = (n) => `${Math.round(n * 100)}%`;

// Column with a rounded top (4px) and square base.
const columnPath = (x, y, w, h, r) => {
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
};

function stackedColumns(el, opts) {
  const { categories, rows, series, percent = false } = opts;

  el.innerHTML = "";
  el.classList.add("chart");

  // legend (always present for 2+ series)
  if (series.length > 1) {
    const legend = document.createElement("ul");
    legend.className = "chartLegend";
    for (const s of [...series].reverse()) {
      const li = document.createElement("li");
      li.innerHTML = `<span class="swatch" style="background:${s.color}"></span>${s.label}`;
      legend.appendChild(li);
    }
    el.appendChild(legend);
  }

  const plot = document.createElement("div");
  plot.className = "chartPlot";
  el.appendChild(plot);

  const tip = document.createElement("div");
  tip.className = "chartTip";
  tip.hidden = true;
  plot.appendChild(tip);

  const draw = () => {
    plot.querySelectorAll("svg").forEach((s) => s.remove());

    const width = Math.max(plot.clientWidth, 320);
    const height = opts.height || 300;
    const m = { top: 12, right: 8, bottom: 28, left: percent ? 40 : 48 };
    const iw = width - m.left - m.right;
    const ih = height - m.top - m.bottom;

    const totals = categories.map((c) =>
      rows[c] ? series.reduce((a, s) => a + (rows[c][s.key] || 0), 0) : 0
    );
    const yMax = percent ? 1 : niceMax(Math.max(...totals));
    const y = (v) => m.top + ih - (v / yMax) * ih;

    const band = iw / categories.length;
    const colW = Math.min(24, band - 2);

    const svg = svgEl("svg", {
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
      role: "img",
      "aria-label": opts.ariaLabel || "",
    });
    plot.insertBefore(svg, tip);

    // gridlines + y ticks
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const v = (yMax / ticks) * i;
      const yy = Math.round(y(v)) + 0.5;
      svgEl("line", { x1: m.left, x2: width - m.right, y1: yy, y2: yy, class: i === 0 ? "axis" : "grid" }, svg);
      const t = svgEl("text", { x: m.left - 6, y: yy + 4, class: "tick", "text-anchor": "end" }, svg);
      t.textContent = percent ? fmtPct(v) : fmtNum(v);
    }

    // empty runs: shaded band + label
    let runStart = null;
    const flush = (end) => {
      if (runStart === null) return;
      const x0 = m.left + runStart * band;
      const w = (end - runStart) * band;
      svgEl("rect", { x: x0 + 1, y: m.top, width: w - 2, height: ih, class: "emptyBand", rx: 4 }, svg);
      const label = opts.emptyLabel ? opts.emptyLabel(categories[runStart], categories[end - 1]) : "";
      if (label && w > 70) {
        const t = svgEl("text", { x: x0 + w / 2, y: m.top + ih / 2, class: "emptyLabel", "text-anchor": "middle" }, svg);
        t.textContent = label;
      }
      runStart = null;
    };
    categories.forEach((c, i) => {
      if (!rows[c]) {
        if (runStart === null) runStart = i;
      } else flush(i);
    });
    flush(categories.length);

    // columns
    categories.forEach((c, i) => {
      const row = rows[c];
      const cx = m.left + i * band + band / 2;

      // x labels: every year if room, else every 5th
      const every = band >= 34 ? 1 : band >= 16 ? 2 : 5;
      const isLast = i === categories.length - 1;
      // always label the last year, unless it would collide with the previous label
      const lastFits = isLast && c % every !== 0 && (c % every) * band >= 30;
      if (c % every === 0 || lastFits) {
        const t = svgEl("text", { x: cx, y: height - 8, class: "tick", "text-anchor": "middle" }, svg);
        t.textContent = every === 1 ? c : `'${String(c).slice(2)}`;
      }

      if (!row) return;
      const total = totals[i];
      if (total === 0) return;

      const g = svgEl("g", { class: "column", tabindex: 0, role: "img" }, svg);
      let acc = 0;
      const nonZero = series.filter((s) => (row[s.key] || 0) > 0);
      series.forEach((s) => {
        const raw = row[s.key] || 0;
        if (raw <= 0) return;
        const v = percent ? raw / total : raw;
        const y0 = y(acc);
        const y1 = y(acc + v);
        acc += v;
        const isTop = s === nonZero[nonZero.length - 1];
        // 2px surface gap between stacked segments
        const gap = isTop ? 0 : 2;
        // nonzero top segments stay at least 2px tall so small values stay visible
        const h = isTop ? Math.max(2, y0 - y1) : Math.max(0, y0 - y1 - gap);
        if (h <= 0) return;
        if (isTop && h > y0 - y1) {
          svgEl("path", { d: columnPath(cx - colW / 2, y0 - h, colW, h, 4), fill: s.color }, g);
          return;
        }
        if (isTop) {
          svgEl("path", { d: columnPath(cx - colW / 2, y1, colW, h, 4), fill: s.color }, g);
        } else {
          svgEl("rect", { x: cx - colW / 2, y: y1 + gap, width: colW, height: h, fill: s.color }, g);
        }
      });

      // hit target: the whole slot
      svgEl("rect", { x: m.left + i * band, y: m.top, width: band, height: ih, class: "hit" }, g);

      const html = opts.tooltip ? opts.tooltip(c, row) : String(c);
      g.setAttribute("aria-label", html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());

      const show = () => {
        tip.innerHTML = html;
        tip.hidden = false;
        const tw = tip.offsetWidth;
        let left = cx + 12;
        if (left + tw > width) left = cx - 12 - tw;
        tip.style.left = `${Math.max(0, left)}px`;
        tip.style.top = `${m.top}px`;
        g.classList.add("active");
      };
      const hide = () => {
        tip.hidden = true;
        g.classList.remove("active");
      };
      g.addEventListener("mouseenter", show);
      g.addEventListener("mouseleave", hide);
      g.addEventListener("focus", show);
      g.addEventListener("blur", hide);
    });
  };

  draw();
  let t;
  window.addEventListener("resize", () => {
    clearTimeout(t);
    t = setTimeout(draw, 100);
  });

  // table view
  if (opts.table) {
    const details = document.createElement("details");
    details.className = "chartTable";
    details.innerHTML = `<summary>Show table</summary>`;
    const table = document.createElement("table");
    table.innerHTML =
      `<thead><tr>${opts.table.columns.map((c) => `<th>${c}</th>`).join("")}</tr></thead>` +
      `<tbody>${opts.table.rows.map((r) => `<tr>${r.map((v) => `<td>${v}</td>`).join("")}</tr>`).join("")}</tbody>`;
    details.appendChild(table);
    el.appendChild(details);
  }
}

const yearRange = (from, to) => {
  const out = [];
  for (let y = from; y <= to; y++) out.push(y);
  return out;
};

const escapeHtml = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

window.Charts = { stackedColumns, yearRange, fmtNum, fmtPct, escapeHtml };
})();
