/**
 * Dependency-free, theme-aware responsive SVG charts with interactive tooltips.
 */
import { escapeHtml } from "./markdown.js";

const tooltipEl = () => document.getElementById("chartTooltip");

export function bindChartTooltips(container) {
  if (!container) return;
  const tip = tooltipEl();
  if (!tip) return;

  container.querySelectorAll("[data-tip-title]").forEach((el) => {
    el.addEventListener("mouseenter", (e) => {
      const title = el.getAttribute("data-tip-title") || "";
      const body = el.getAttribute("data-tip-body") || "";
      tip.innerHTML = `<strong>${escapeHtml(title)}</strong>${escapeHtml(body).replace(/\n/g, "<br>")}`;
      tip.hidden = false;
      positionTooltip(e, tip);
    });
    el.addEventListener("mousemove", (e) => positionTooltip(e, tip));
    el.addEventListener("mouseleave", () => {
      tip.hidden = true;
    });
  });
}

function positionTooltip(event, tip) {
  const pad = 14;
  const x = Math.min(window.innerWidth - tip.offsetWidth - pad, event.clientX + 14);
  const y = Math.max(pad, event.clientY - tip.offsetHeight - 10);
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
}

function niceMax(val) {
  if (val <= 0) return 10;
  const exp = Math.pow(10, Math.floor(Math.log10(val)));
  const frac = val / exp;
  if (frac <= 1.2) return 1.2 * exp;
  if (frac <= 2) return 2 * exp;
  if (frac <= 2.5) return 2.5 * exp;
  if (frac <= 5) return 5 * exp;
  if (frac <= 7.5) return 7.5 * exp;
  return 10 * exp;
}

/**
 * Trend Line + Area Chart (supports optional secondary series and null gaps).
 */
export function renderLineChart({
  labels,
  primary,
  secondary = null,
  primaryLabel = "Value",
  secondaryLabel = "",
  unit = "",
  height = 250,
}) {
  const W = 680;
  const H = height;
  const pad = { top: 20, right: 20, bottom: 38, left: 48 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const allVals = [
    ...primary.filter((v) => v !== null && v !== undefined),
    ...(secondary ? secondary.filter((v) => v !== null && v !== undefined) : []),
  ];
  const maxY = niceMax(Math.max(...allVals, 1));
  const stepX = labels.length > 1 ? plotW / (labels.length - 1) : plotW;

  const xOf = (i) => pad.left + (labels.length > 1 ? i * stepX : plotW / 2);
  const yOf = (v) => pad.top + plotH - (v / maxY) * plotH;

  // Gridlines
  const ticks = 4;
  let gridSvg = "";
  for (let t = 0; t <= ticks; t++) {
    const val = (maxY / ticks) * t;
    const y = yOf(val);
    const label = unit === "LPA" ? `${val.toFixed(val >= 20 ? 0 : 1)}` : `${Math.round(val)}`;
    gridSvg += `
      <line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--chart-grid)" stroke-width="1"/>
      <text x="${pad.left - 10}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--fg-faint)">${escapeHtml(label)}</text>
    `;
  }

  // Split into contiguous segments around null values (e.g., 2024-25 gap)
  function buildPaths(series) {
    const segments = [];
    let current = [];
    series.forEach((v, i) => {
      if (v === null || v === undefined) {
        if (current.length) segments.push(current);
        current = [];
      } else {
        current.push({ x: xOf(i), y: yOf(v), v, i });
      }
    });
    if (current.length) segments.push(current);
    return segments;
  }

  const pSegs = buildPaths(primary);
  let areaSvg = "";
  let lineSvg = "";

  const gradId = `areaGrad_${Math.random().toString(36).slice(2, 8)}`;
  pSegs.forEach((seg) => {
    if (seg.length >= 2) {
      const d = seg.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
      const areaD = `${d} L${seg[seg.length - 1].x.toFixed(1)},${(pad.top + plotH).toFixed(1)} L${seg[0].x.toFixed(1)},${(pad.top + plotH).toFixed(1)} Z`;
      areaSvg += `<path d="${areaD}" fill="url(#${gradId})"/>`;
      lineSvg += `<path d="${d}" fill="none" stroke="var(--chart-1)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
  });

  // Dashed connector across gap if present
  for (let s = 0; s < pSegs.length - 1; s++) {
    const a = pSegs[s][pSegs[s].length - 1];
    const b = pSegs[s + 1][0];
    lineSvg += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="var(--warning)" stroke-width="1.5" stroke-dasharray="4 4" opacity="0.8"/>`;
  }

  let secSvg = "";
  if (secondary) {
    const sSegs = buildPaths(secondary);
    sSegs.forEach((seg) => {
      if (seg.length >= 2) {
        const d = seg.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
        secSvg += `<path d="${d}" fill="none" stroke="var(--chart-2)" stroke-width="2" stroke-dasharray="5 4" stroke-linejoin="round" stroke-linecap="round"/>`;
      }
    });
  }

  // Gap markers & X axis labels & points
  let pointsSvg = "";
  let xLabelsSvg = "";
  labels.forEach((lbl, i) => {
    const x = xOf(i);
    const shortLbl = lbl.length === 7 ? lbl.slice(2) : lbl;
    const isGap = primary[i] === null || primary[i] === undefined;
    xLabelsSvg += `<text x="${x}" y="${H - 12}" text-anchor="middle" font-size="11" fill="${isGap ? "var(--warning)" : "var(--fg-muted)"}">${escapeHtml(shortLbl)}</text>`;

    if (isGap) {
      pointsSvg += `
        <line x1="${x}" y1="${pad.top}" x2="${x}" y2="${pad.top + plotH}" stroke="var(--warning)" stroke-width="1" stroke-dasharray="3 3" opacity="0.45"/>
        <circle cx="${x}" cy="${pad.top + plotH - 10}" r="4" fill="var(--warning-soft)" stroke="var(--warning)" stroke-width="1.5"
          data-tip-title="${escapeHtml(lbl)}" data-tip-body="No data available in dataset"/>
      `;
    } else {
      const pv = primary[i];
      const pFmt = unit === "LPA" ? `₹${Number(pv).toFixed(2)} LPA` : `${pv.toLocaleString()}`;
      let tipBody = `${primaryLabel}: ${pFmt}`;
      if (secondary && secondary[i] !== null && secondary[i] !== undefined) {
        const sv = secondary[i];
        const sFmt = unit === "LPA" ? `₹${Number(sv).toFixed(2)} LPA` : `${sv.toLocaleString()}`;
        tipBody += `\n${secondaryLabel}: ${sFmt}`;
      }
      const py = yOf(pv);
      pointsSvg += `
        <circle cx="${x}" cy="${py}" r="4.5" fill="var(--bg-surface)" stroke="var(--chart-1)" stroke-width="2.2"
          style="cursor:pointer" data-tip-title="${escapeHtml(lbl)}" data-tip-body="${escapeHtml(tipBody)}"/>
      `;
      if (secondary && secondary[i] !== null && secondary[i] !== undefined) {
        const sy = yOf(secondary[i]);
        pointsSvg += `
          <circle cx="${x}" cy="${sy}" r="3.6" fill="var(--bg-surface)" stroke="var(--chart-2)" stroke-width="2"
            style="cursor:pointer" data-tip-title="${escapeHtml(lbl)}" data-tip-body="${escapeHtml(tipBody)}"/>
        `;
      }
    }
  });

  return `
    <svg class="svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(primaryLabel)} trend chart">
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--chart-1)" stop-opacity="0.18"/>
          <stop offset="100%" stop-color="var(--chart-1)" stop-opacity="0.01"/>
        </linearGradient>
      </defs>
      ${gridSvg}
      ${areaSvg}
      ${lineSvg}
      ${secSvg}
      ${pointsSvg}
      ${xLabelsSvg}
    </svg>
  `;
}

/**
 * Stacked Vertical Bar Chart for Branch-wise Comparisons across Years.
 */
export function renderStackedBarChart({ labels, series, height = 250 }) {
  const W = 680;
  const H = height;
  const pad = { top: 20, right: 18, bottom: 38, left: 48 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const totals = labels.map((_, i) =>
    series.reduce((sum, s) => sum + (s.values[i] || 0), 0)
  );
  const maxY = niceMax(Math.max(...totals, 1));
  const slotW = plotW / Math.max(labels.length, 1);
  const barW = Math.min(40, slotW * 0.58);

  let gridSvg = "";
  for (let t = 0; t <= 4; t++) {
    const val = (maxY / 4) * t;
    const y = pad.top + plotH - (val / maxY) * plotH;
    gridSvg += `
      <line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--chart-grid)" stroke-width="1"/>
      <text x="${pad.left - 10}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--fg-faint)">${Math.round(val)}</text>
    `;
  }

  let barsSvg = "";
  let xLabelsSvg = "";
  labels.forEach((lbl, i) => {
    const cx = pad.left + slotW * i + slotW / 2;
    const x = cx - barW / 2;
    const shortLbl = lbl.length === 7 ? lbl.slice(2) : lbl;
    xLabelsSvg += `<text x="${cx}" y="${H - 12}" text-anchor="middle" font-size="11" fill="var(--fg-muted)">${escapeHtml(shortLbl)}</text>`;

    let yCursor = pad.top + plotH;
    const tipLines = series.map((s) => `${s.name}: ${(s.values[i] || 0).toLocaleString()}`);
    tipLines.push(`Total: ${totals[i].toLocaleString()}`);
    const tipBody = tipLines.join("\n");

    series.forEach((s, si) => {
      const val = s.values[i] || 0;
      if (val <= 0) return;
      const h = (val / maxY) * plotH;
      const y = yCursor - h;
      const isTop = si === series.length - 1 || series.slice(si + 1).every((ns) => !(ns.values[i] > 0));
      const r = isTop ? Math.min(4, h / 2) : 0;
      barsSvg += `<rect x="${x}" y="${y}" width="${barW}" height="${Math.max(h, 1)}" rx="${r}" fill="${s.color}"
        style="cursor:pointer" data-tip-title="${escapeHtml(lbl)}" data-tip-body="${escapeHtml(tipBody)}"/>`;
      yCursor = y;
    });
  });

  return `
    <svg class="svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Stacked bar chart">
      ${gridSvg}
      ${barsSvg}
      ${xLabelsSvg}
    </svg>
  `;
}

/**
 * Simple Vertical Bar Chart (used for LPA brackets & inline chat snapshots).
 */
export function renderBarChart({ items, height = 210, color = "var(--chart-1)", unit = "offers" }) {
  const W = 560;
  const H = height;
  const pad = { top: 18, right: 16, bottom: 38, left: 42 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const maxY = niceMax(Math.max(...items.map((d) => d.value), 1));
  const slotW = plotW / Math.max(items.length, 1);
  const barW = Math.min(48, slotW * 0.56);

  let gridSvg = "";
  for (let t = 0; t <= 4; t++) {
    const val = (maxY / 4) * t;
    const y = pad.top + plotH - (val / maxY) * plotH;
    gridSvg += `
      <line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--chart-grid)" stroke-width="1"/>
      <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--fg-faint)">${Math.round(val)}</text>
    `;
  }

  let barsSvg = "";
  items.forEach((d, i) => {
    const cx = pad.left + slotW * i + slotW / 2;
    const x = cx - barW / 2;
    const h = (d.value / maxY) * plotH;
    const y = pad.top + plotH - h;
    const short = d.label.length > 13 ? d.label.slice(0, 12) + "…" : d.label;
    const tip = `${d.value.toLocaleString()} ${unit}${d.extra ? `\n${d.extra}` : ""}`;
    barsSvg += `
      <rect x="${x}" y="${y}" width="${barW}" height="${Math.max(h, d.value > 0 ? 2 : 0)}" rx="4" fill="${color}"
        style="cursor:pointer" data-tip-title="${escapeHtml(d.label)}" data-tip-body="${escapeHtml(tip)}"/>
      ${d.value > 0 ? `<text x="${cx}" y="${Math.max(y - 5, 11)}" text-anchor="middle" font-size="10.5" font-weight="600" fill="var(--fg-secondary)">${d.value.toLocaleString()}</text>` : ""}
      <text x="${cx}" y="${H - 13}" text-anchor="middle" font-size="10.5" fill="var(--fg-muted)">${escapeHtml(short)}</text>
    `;
  });

  return `
    <svg class="svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Distribution bar chart">
      ${gridSvg}
      ${barsSvg}
    </svg>
  `;
}

/**
 * Donut Chart for Branch Share.
 */
export function renderDonutChart({ items, centerLabel = "Offers", size = 190 }) {
  const total = items.reduce((s, d) => s + d.value, 0) || 1;
  const r = 68;
  const stroke = 20;
  const cx = size / 2;
  const cy = size / 2;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  const segs = items
    .filter((d) => d.value > 0)
    .map((d) => {
      const pct = d.value / total;
      const len = pct * circ;
      const dash = `${Math.max(len - 2, 1)} ${circ}`;
      const rot = (offset / circ) * 360 - 90;
      offset += len;
      const tip = `${d.value.toLocaleString()} offers (${(pct * 100).toFixed(1)}%)`;
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${d.color}" stroke-width="${stroke}"
        stroke-dasharray="${dash}" transform="rotate(${rot} ${cx} ${cy})"
        style="cursor:pointer" data-tip-title="${escapeHtml(d.label)}" data-tip-body="${escapeHtml(tip)}"/>`;
    })
    .join("");

  return `
    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" style="display:block;margin:0 auto" role="img" aria-label="Share donut chart">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--bg-surface-subtle)" stroke-width="${stroke}"/>
      ${segs}
      <text x="${cx}" y="${cy - 3}" text-anchor="middle" font-size="22" font-weight="700" fill="var(--fg-primary)" class="tabular">${total.toLocaleString()}</text>
      <text x="${cx}" y="${cy + 16}" text-anchor="middle" font-size="11" fill="var(--fg-muted)">${escapeHtml(centerLabel)}</text>
    </svg>
  `;
}
