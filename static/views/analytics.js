/**
 * Placement Analytics Dashboard view.
 * All numbers come directly from /analytics (real CSV aggregates).
 */
import { api } from "../api.js";
import {
  bindChartTooltips,
  renderBarChart,
  renderDonutChart,
  renderLineChart,
  renderStackedBarChart,
} from "../charts.js";
import { icon } from "../icons.js";
import { escapeHtml } from "../markdown.js";

const BRANCH_COLORS = {
  CE: "var(--chart-1)",
  "E&TC": "var(--chart-2)",
  IT: "var(--chart-3)",
  PG: "var(--chart-4)",
};

let state = {
  year: "all",
  trendMetric: "offers",
  data: null,
};

function renderSkeleton(container) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Analytics</div>
        <h1 class="page-title">Placement Analytics</h1>
        <p class="page-subtitle">Loading live aggregates from indexed placement records…</p>
      </div>
    </div>
    <div class="skeleton-grid">
      <div class="skeleton skeleton-kpi"></div>
      <div class="skeleton skeleton-kpi"></div>
      <div class="skeleton skeleton-kpi"></div>
      <div class="skeleton skeleton-kpi"></div>
    </div>
    <div class="charts-grid-asymmetric">
      <div class="skeleton skeleton-card"></div>
      <div class="skeleton skeleton-card"></div>
    </div>
  `;
}

function renderTrendChart(yearly, missingYears) {
  // Insert explicit null gap for missing academic years (e.g., 2024-25)
  const map = new Map(yearly.map((y) => [y.year, y]));
  const allLabels = [...new Set([...yearly.map((y) => y.year), ...missingYears])].sort();

  if (state.trendMetric === "offers") {
    return {
      svg: renderLineChart({
        labels: allLabels,
        primary: allLabels.map((yr) => (map.has(yr) ? map.get(yr).offers : null)),
        primaryLabel: "Total offers",
        unit: "offers",
      }),
      legend: `
        <span class="legend-item"><span class="legend-swatch" style="background:var(--chart-1)"></span>Total offers</span>
        ${missingYears.length ? `<span class="legend-item"><span class="legend-swatch" style="background:var(--warning)"></span>Missing year (${escapeHtml(missingYears.join(", "))})</span>` : ""}
      `,
    };
  }

  if (state.trendMetric === "avg_lpa") {
    return {
      svg: renderLineChart({
        labels: allLabels,
        primary: allLabels.map((yr) => (map.has(yr) ? map.get(yr).avg_lpa : null)),
        secondary: allLabels.map((yr) => (map.has(yr) ? map.get(yr).median_lpa : null)),
        primaryLabel: "Weighted avg LPA",
        secondaryLabel: "Median LPA",
        unit: "LPA",
      }),
      legend: `
        <span class="legend-item"><span class="legend-swatch" style="background:var(--chart-1)"></span>Weighted average (LPA)</span>
        <span class="legend-item"><span class="legend-swatch" style="background:var(--chart-2)"></span>Median (LPA)</span>
      `,
    };
  }

  return {
    svg: renderLineChart({
      labels: allLabels,
      primary: allLabels.map((yr) => (map.has(yr) ? map.get(yr).max_lpa : null)),
      primaryLabel: "Highest offer LPA",
      unit: "LPA",
    }),
    legend: `
      <span class="legend-item"><span class="legend-swatch" style="background:var(--chart-1)"></span>Highest package with an offer (LPA)</span>
    `,
  };
}

function pct(part, total) {
  if (!total) return 0;
  return (part / total) * 100;
}

export async function renderAnalytics(container, { onAskQuestion, onNavigateSources }) {
  renderSkeleton(container);

  let data;
  try {
    data = await api.analytics(state.year);
    state.data = data;
  } catch (err) {
    container.innerHTML = `
      <div class="card">
        <div class="empty-state">
          <div style="color:var(--danger)">${icon("alertTriangle", 28)}</div>
          <h3 style="color:var(--fg-primary)">Could not load analytics</h3>
          <p>${escapeHtml(err.message)}</p>
          <button id="analyticsRetryBtn" class="btn btn-secondary btn-sm" type="button">${icon("refresh", 14)} Retry</button>
        </div>
      </div>
    `;
    container.querySelector("#analyticsRetryBtn")?.addEventListener("click", () =>
      renderAnalytics(container, { onAskQuestion, onNavigateSources })
    );
    return;
  }

  const { overview, yearly, branches, lpa_brackets, top_recruiters, top_packages, data_notes } = data;
  const scopeLabel = overview.scope === "all" ? "All indexed years (2017-18 to 2025-26)" : `Academic year ${overview.scope}`;
  const trend = renderTrendChart(yearly, data_notes.missing_years || []);

  const genderTotal = overview.male_offers + overview.female_offers;
  const groupTotal = overview.group_i_offers + overview.group_ii_offers;

  const yearOptions = [
    `<option value="all" ${state.year === "all" ? "selected" : ""}>All years (${overview.available_years.length})</option>`,
    ...[...overview.available_years]
      .reverse()
      .map((yr) => `<option value="${yr}" ${state.year === yr ? "selected" : ""}>${yr}</option>`),
  ].join("");

  const branchDonut = renderDonutChart({
    items: branches.map((b) => ({
      label: b.branch,
      value: b.offers,
      color: BRANCH_COLORS[b.branch] || "var(--chart-3)",
    })),
    centerLabel: "Offers",
  });

  const branchStacked = renderStackedBarChart({
    labels: yearly.map((y) => y.year),
    series: [
      { name: "CE", color: BRANCH_COLORS.CE, values: yearly.map((y) => y.ce) },
      { name: "E&TC", color: BRANCH_COLORS["E&TC"], values: yearly.map((y) => y.entc) },
      { name: "IT", color: BRANCH_COLORS.IT, values: yearly.map((y) => y.it) },
      { name: "PG", color: BRANCH_COLORS.PG, values: yearly.map((y) => y.pg) },
    ],
  });

  const bracketChart = renderBarChart({
    items: lpa_brackets.map((b) => ({
      label: b.label,
      value: b.offers,
      extra: `${b.drives} drive${b.drives === 1 ? "" : "s"}`,
    })),
    height: 215,
    color: "var(--chart-1)",
    unit: "offers",
  });

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Analytics Dashboard</div>
        <h1 class="page-title">Placement Analytics</h1>
        <p class="page-subtitle">${escapeHtml(scopeLabel)} · ${overview.offered_rows.toLocaleString()} active drives from <code>${escapeHtml(data_notes.source_file)}</code></p>
      </div>
      <div class="page-controls">
        <select id="analyticsYearSelect" class="select-input" aria-label="Filter by academic year">
          ${yearOptions}
        </select>
        <button id="askAnalyticsBtn" class="btn btn-navy btn-sm" type="button">
          ${icon("sparkles", 14)}
          <span>Ask AI about this view</span>
        </button>
      </div>
    </div>

    ${data_notes.missing_years.length ? `
      <div class="callout callout-warning">
        <span class="callout-icon">${icon("alertTriangle", 16)}</span>
        <span><strong>Incomplete year coverage:</strong> Academic year <strong>${escapeHtml(data_notes.missing_years.join(", "))}</strong> is not present in the indexed CSV dataset. Trend lines mark this gap explicitly rather than interpolating.</span>
      </div>
    ` : ""}

    <!-- KPI Cards -->
    <section class="kpi-grid" aria-label="Key placement metrics">
      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Total Placement Offers</span>
          <span class="kpi-icon">${icon("users", 15)}</span>
        </div>
        <div class="kpi-value">${overview.total_offers.toLocaleString()}</div>
        <div class="kpi-meta">${overview.offered_rows.toLocaleString()} drives with offers · ${overview.zero_offer_rows} zero-offer entries</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Highest Package</span>
          <span class="kpi-icon">${icon("award", 15)}</span>
        </div>
        <div class="kpi-value">₹${overview.highest_lpa.toFixed(2)} <span style="font-size:15px;font-weight:500;color:var(--fg-muted)">LPA</span></div>
        <div class="kpi-meta">${escapeHtml(overview.highest_company || "N/A")}${overview.highest_year ? ` · ${escapeHtml(overview.highest_year)}` : ""}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Average Package</span>
          <span class="kpi-icon">${icon("trendingUp", 15)}</span>
        </div>
        <div class="kpi-value">₹${overview.avg_lpa.toFixed(2)} <span style="font-size:15px;font-weight:500;color:var(--fg-muted)">LPA</span></div>
        <div class="kpi-meta">Weighted avg · Median ₹${overview.median_lpa.toFixed(2)} LPA</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">Recruiting Companies</span>
          <span class="kpi-icon">${icon("building", 15)}</span>
        </div>
        <div class="kpi-value">${overview.unique_companies.toLocaleString()}</div>
        <div class="kpi-meta">${overview.raw_company_labels.toLocaleString()} distinct drive labels</div>
      </div>
    </section>

    <!-- Primary Charts -->
    <section class="charts-grid-asymmetric">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Year-wise Placement Trends</h2>
            <p class="card-subtitle">Across all available academic years</p>
          </div>
          <div class="segmented" role="tablist" aria-label="Trend metric">
            <button type="button" class="seg-btn ${state.trendMetric === "offers" ? "active" : ""}" data-metric="offers">Offers</button>
            <button type="button" class="seg-btn ${state.trendMetric === "avg_lpa" ? "active" : ""}" data-metric="avg_lpa">Avg / Median</button>
            <button type="button" class="seg-btn ${state.trendMetric === "max_lpa" ? "active" : ""}" data-metric="max_lpa">Highest LPA</button>
          </div>
        </div>
        <div class="card-body">
          ${trend.svg}
          <div class="chart-legend">${trend.legend}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Branch Share</h2>
            <p class="card-subtitle">${escapeHtml(overview.scope === "all" ? "Combined 2017–2026 offers" : `${overview.scope} offers`)}</p>
          </div>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:14px;justify-content:center">
          ${branchDonut}
          <div class="chart-legend" style="justify-content:center;margin-top:0">
            ${branches
              .map((b) => {
                const total = overview.total_offers || 1;
                return `<span class="legend-item"><span class="legend-swatch" style="background:${BRANCH_COLORS[b.branch]}"></span>${escapeHtml(b.branch)}: <strong style="color:var(--fg-primary)" class="tabular">${b.offers.toLocaleString()}</strong> (${((b.offers / total) * 100).toFixed(1)}%)</span>`;
              })
              .join("")}
          </div>
        </div>
      </div>
    </section>

    <!-- Branch Stacked Comparison & Package Brackets -->
    <section class="charts-grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Branch-wise Yearly Comparison</h2>
            <p class="card-subtitle">Offer counts stacked by CE, E&amp;TC, IT &amp; PG</p>
          </div>
        </div>
        <div class="card-body">
          ${branchStacked}
          <div class="chart-legend">
            ${Object.entries(BRANCH_COLORS)
              .map(([name, color]) => `<span class="legend-item"><span class="legend-swatch" style="background:${color}"></span>${escapeHtml(name)}</span>`)
              .join("")}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Package Distribution</h2>
            <p class="card-subtitle">Offers grouped by CTC bracket (${escapeHtml(overview.scope === "all" ? "all years" : overview.scope)})</p>
          </div>
        </div>
        <div class="card-body">
          ${bracketChart}
          <div class="split-list" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border-subtle)">
            <div class="split-group">
              <div class="split-header">
                <span class="split-title">Gender Split</span>
                <span class="split-values">M ${overview.male_offers.toLocaleString()} · F ${overview.female_offers.toLocaleString()}</span>
              </div>
              <div class="split-bar-track">
                <div class="split-bar-seg" style="width:${pct(overview.male_offers, genderTotal).toFixed(1)}%;background:var(--chart-1)"></div>
                <div class="split-bar-seg" style="width:${pct(overview.female_offers, genderTotal).toFixed(1)}%;background:var(--chart-2)"></div>
              </div>
              <div class="split-caption">
                <span>Male ${pct(overview.male_offers, genderTotal).toFixed(1)}%</span>
                <span>Female ${pct(overview.female_offers, genderTotal).toFixed(1)}%</span>
              </div>
            </div>

            <div class="split-group">
              <div class="split-header">
                <span class="split-title">Recruitment Group</span>
                <span class="split-values">Group I ${overview.group_i_offers.toLocaleString()} · Group II ${overview.group_ii_offers.toLocaleString()}</span>
              </div>
              <div class="split-bar-track">
                <div class="split-bar-seg" style="width:${pct(overview.group_i_offers, groupTotal).toFixed(1)}%;background:var(--chart-3)"></div>
                <div class="split-bar-seg" style="width:${pct(overview.group_ii_offers, groupTotal).toFixed(1)}%;background:var(--chart-4)"></div>
              </div>
              <div class="split-caption">
                <span>Group I ${pct(overview.group_i_offers, groupTotal).toFixed(1)}%</span>
                <span>Group II ${pct(overview.group_ii_offers, groupTotal).toFixed(1)}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Tables: Top Recruiters & Highest Packages -->
    <section class="charts-grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Top Recruiting Companies</h2>
            <p class="card-subtitle">Click a company to ask the assistant about its drives</p>
          </div>
        </div>
        <div class="card-body-flush">
          <div class="table-scroll" style="border:none;border-radius:0;margin:0">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th class="num">Offers</th>
                  <th class="num">Drives</th>
                  <th class="num">Peak LPA</th>
                </tr>
              </thead>
              <tbody>
                ${top_recruiters
                  .map(
                    (c) => `
                  <tr class="clickable" data-ask-company="${escapeHtml(c.company)}" title="Ask AI about ${escapeHtml(c.company)}">
                    <td><strong>${escapeHtml(c.company)}</strong></td>
                    <td class="num">${c.offers.toLocaleString()}</td>
                    <td class="num" style="color:var(--fg-muted)">${c.drives}</td>
                    <td class="num">₹${c.max_lpa.toFixed(2)}</td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Highest-Paying Drives</h2>
            <p class="card-subtitle">Drives with at least one offer recorded</p>
          </div>
        </div>
        <div class="card-body-flush">
          <div class="table-scroll" style="border:none;border-radius:0;margin:0">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Year</th>
                  <th class="num">Offers</th>
                  <th class="num">Package</th>
                </tr>
              </thead>
              <tbody>
                ${top_packages
                  .map(
                    (d) => `
                  <tr class="clickable" data-ask-drive="${escapeHtml(d.base)}" data-ask-year="${escapeHtml(d.year)}">
                    <td><strong>${escapeHtml(d.company)}</strong></td>
                    <td><span class="pill pill-neutral">${escapeHtml(d.year)}</span></td>
                    <td class="num">${d.offers}</td>
                    <td class="num"><strong>₹${d.lpa.toFixed(2)} LPA</strong></td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>

    <div class="callout callout-info" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
      <div style="display:flex;align-items:center;gap:9px">
        <span class="callout-icon" style="margin-top:0">${icon("info", 16)}</span>
        <span>All metrics are computed live from <strong>${escapeHtml(data_notes.source_file)}</strong>. Counts reflect total offers, not necessarily unique students. ${data_notes.branch_sum_mismatches} source rows show slight differences between reported Total and branch sum.</span>
      </div>
      <button id="inspectSourcesBtn" class="btn btn-secondary btn-sm" type="button">Inspect Data Sources</button>
    </div>
  `;

  bindChartTooltips(container);

  container.querySelector("#analyticsYearSelect")?.addEventListener("change", (e) => {
    state.year = e.target.value;
    renderAnalytics(container, { onAskQuestion, onNavigateSources });
  });

  container.querySelectorAll("[data-metric]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.trendMetric = btn.getAttribute("data-metric");
      renderAnalytics(container, { onAskQuestion, onNavigateSources });
    });
  });

  container.querySelector("#askAnalyticsBtn")?.addEventListener("click", () => {
    const q =
      state.year === "all"
        ? "Summarize the overall placement trend across available years."
        : `Give me a complete summary of placements in ${state.year}.`;
    onAskQuestion(q);
  });

  container.querySelector("#inspectSourcesBtn")?.addEventListener("click", () => {
    onNavigateSources();
  });

  container.querySelectorAll("[data-ask-company]").forEach((row) => {
    row.addEventListener("click", () => {
      const comp = row.getAttribute("data-ask-company");
      const yrText = state.year === "all" ? "across available years" : `in ${state.year}`;
      onAskQuestion(`How many offers did ${comp} make ${yrText}?`);
    });
  });

  container.querySelectorAll("[data-ask-drive]").forEach((row) => {
    row.addEventListener("click", () => {
      const comp = row.getAttribute("data-ask-drive");
      const yr = row.getAttribute("data-ask-year");
      onAskQuestion(`Show details for ${comp} in ${yr}.`);
    });
  });
}
