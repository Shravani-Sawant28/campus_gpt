/**
 * Data Sources & Live Drive Explorer view.
 */
import { api } from "../api.js";
import { icon } from "../icons.js";
import { escapeHtml } from "../markdown.js";

let explorerState = {
  q: "",
  year: "all",
  group: "",
  offeredOnly: false,
  sort: "year_desc",
  offset: 0,
  limit: 25,
};

let searchTimer = null;

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const kb = bytes / 1024;
  return kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${kb.toFixed(1)} KB`;
}

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
}

export async function renderSources(container, { prefilter = null, onAskQuestion } = {}) {
  if (prefilter) {
    explorerState.q = prefilter.company || "";
    explorerState.year = prefilter.year || "all";
    explorerState.offset = 0;
  }

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Data Sources</div>
        <h1 class="page-title">Indexed Knowledge Sources</h1>
        <p class="page-subtitle">Loading dataset metadata and drive explorer…</p>
      </div>
    </div>
    <div class="skeleton skeleton-card"></div>
  `;

  let meta;
  try {
    meta = await api.sources();
  } catch (err) {
    container.innerHTML = `
      <div class="card">
        <div class="empty-state">
          <div style="color:var(--danger)">${icon("alertTriangle", 28)}</div>
          <h3 style="color:var(--fg-primary)">Could not load sources</h3>
          <p>${escapeHtml(err.message)}</p>
        </div>
      </div>
    `;
    return;
  }

  const src = meta.primary_source;
  const yearOptions = [
    `<option value="all" ${explorerState.year === "all" ? "selected" : ""}>All years</option>`,
    ...[...src.years_available]
      .reverse()
      .map((yr) => `<option value="${yr}" ${explorerState.year === yr ? "selected" : ""}>${yr}</option>`),
  ].join("");

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Data Sources</div>
        <h1 class="page-title">Indexed Knowledge Sources</h1>
        <p class="page-subtitle">Verify every file, academic year, and drive record behind assistant answers.</p>
      </div>
      <div class="page-controls">
        ${meta.reference_links
          .map(
            (l) => `
          <a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">
            ${icon("externalLink", 14)}
            <span>${escapeHtml(l.label)}</span>
          </a>`
          )
          .join("")}
      </div>
    </div>

    <!-- Primary Source Card -->
    <div class="card">
      <div class="card-header">
        <div style="display:flex;align-items:center;gap:12px">
          <span class="kpi-icon" style="width:36px;height:36px">${icon("fileText", 18)}</span>
          <div>
            <h2 class="card-title" style="font-family:var(--font-mono);font-size:13.5px">${escapeHtml(src.name)}</h2>
            <p class="card-subtitle">${escapeHtml(src.kind)} · Updated ${escapeHtml(formatDate(src.last_modified))} · ${formatBytes(src.size_bytes)}</p>
          </div>
        </div>
        <span class="pill pill-green">${icon("check", 12)} Indexed</span>
      </div>
      <div class="card-body" style="display:flex;flex-direction:column;gap:18px">
        <div class="kpi-grid" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">
          <div style="padding:12px 14px;border:1px solid var(--border);border-radius:10px;background:var(--bg-canvas)">
            <div class="kpi-label">Drive Rows</div>
            <div style="font-size:20px;font-weight:650;margin-top:4px" class="tabular">${src.records.toLocaleString()}</div>
          </div>
          <div style="padding:12px 14px;border:1px solid var(--border);border-radius:10px;background:var(--bg-canvas)">
            <div class="kpi-label">Active Drives</div>
            <div style="font-size:20px;font-weight:650;margin-top:4px" class="tabular">${src.offered_records.toLocaleString()}</div>
          </div>
          <div style="padding:12px 14px;border:1px solid var(--border);border-radius:10px;background:var(--bg-canvas)">
            <div class="kpi-label">Zero-Offer Rows</div>
            <div style="font-size:20px;font-weight:650;margin-top:4px" class="tabular">${src.zero_offer_records.toLocaleString()}</div>
          </div>
          <div style="padding:12px 14px;border:1px solid var(--border);border-radius:10px;background:var(--bg-canvas)">
            <div class="kpi-label">Companies</div>
            <div style="font-size:20px;font-weight:650;margin-top:4px" class="tabular">${src.unique_companies.toLocaleString()}</div>
          </div>
        </div>

        <div>
          <div style="font-size:12px;font-weight:600;color:var(--fg-muted);text-transform:uppercase;letter-spacing:0.03em;margin-bottom:8px">Academic Year Coverage</div>
          <div class="coverage-grid">
            ${meta.year_coverage
              .map(
                (y) => `
              <div class="coverage-cell ${y.available ? "available" : "missing"}">
                <span class="coverage-yr">${escapeHtml(y.year)}</span>
                <span class="coverage-val">${y.available ? `${y.offers.toLocaleString()} offers` : "Missing"}</span>
              </div>
            `
              )
              .join("")}
          </div>
        </div>

        <div style="font-size:12.5px;color:var(--fg-muted)">
          <strong style="color:var(--fg-secondary)">Retrieval pipeline:</strong> ${escapeHtml(meta.retrieval_method)}
        </div>
      </div>
    </div>

    <!-- Live Searchable Drive Explorer -->
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Placement Drive Explorer</h2>
          <p class="card-subtitle">Search and filter raw indexed records directly</p>
        </div>
        <span id="drivesCountBadge" class="pill pill-neutral">Loading…</span>
      </div>
      <div class="card-body" style="padding-bottom:12px">
        <div class="filter-bar">
          <div class="search-wrap">
            <span class="search-icon">${icon("search", 15)}</span>
            <input id="driveSearchInput" class="text-input" type="search" placeholder="Search company name…" value="${escapeHtml(explorerState.q)}">
          </div>
          <select id="driveYearFilter" class="select-input" aria-label="Filter year">${yearOptions}</select>
          <select id="driveGroupFilter" class="select-input" aria-label="Filter group">
            <option value="" ${explorerState.group === "" ? "selected" : ""}>All groups</option>
            <option value="I" ${explorerState.group === "I" ? "selected" : ""}>Group I</option>
            <option value="II" ${explorerState.group === "II" ? "selected" : ""}>Group II</option>
          </select>
          <select id="driveSortSelect" class="select-input" aria-label="Sort drives">
            <option value="year_desc" ${explorerState.sort === "year_desc" ? "selected" : ""}>Year (newest)</option>
            <option value="year_asc" ${explorerState.sort === "year_asc" ? "selected" : ""}>Year (oldest)</option>
            <option value="offers_desc" ${explorerState.sort === "offers_desc" ? "selected" : ""}>Most offers</option>
            <option value="lpa_desc" ${explorerState.sort === "lpa_desc" ? "selected" : ""}>Highest LPA</option>
            <option value="company_asc" ${explorerState.sort === "company_asc" ? "selected" : ""}>Company (A–Z)</option>
          </select>
          <label class="checkbox-pill">
            <input id="driveOfferedOnly" type="checkbox" ${explorerState.offeredOnly ? "checked" : ""}>
            <span>Offers &gt; 0</span>
          </label>
        </div>
      </div>

      <div id="drivesTableWrap" class="table-scroll" style="border:none;border-top:1px solid var(--border-subtle);border-radius:0;margin:0"></div>
      <div id="drivesPagination" class="pagination-row"></div>
    </div>

    <!-- Schema & Data Integrity -->
    <section class="charts-grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Dataset Schema</h2>
            <p class="card-subtitle">${src.schema.length} columns indexed from CSV</p>
          </div>
        </div>
        <div class="card-body-flush">
          <div class="table-scroll" style="border:none;border-radius:0;margin:0">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Column</th>
                  <th>Type</th>
                  <th class="num">Non-null</th>
                </tr>
              </thead>
              <tbody>
                ${src.schema
                  .map(
                    (c) => `
                  <tr>
                    <td><code style="font-family:var(--font-mono);font-size:12px">${escapeHtml(c.column)}</code></td>
                    <td><span class="pill pill-neutral">${escapeHtml(c.type)}</span></td>
                    <td class="num">${c.non_null.toLocaleString()}</td>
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
            <h2 class="card-title">Data Quality Notes</h2>
            <p class="card-subtitle">Automatically detected discrepancies in source file</p>
          </div>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:12px">
          ${src.years_missing.length ? `
            <div class="callout callout-warning">
              <span class="callout-icon">${icon("alertTriangle", 15)}</span>
              <span>Missing academic year(s): <strong>${escapeHtml(src.years_missing.join(", "))}</strong>. Queries for this year explicitly state unavailable data.</span>
            </div>
          ` : ""}
          <div class="callout callout-info">
            <span class="callout-icon">${icon("info", 15)}</span>
            <span><strong>${src.zero_offer_records}</strong> rows record 0 offers (e.g., pending or zero-selection drives) and are excluded from weighted average package calculations.</span>
          </div>
          ${meta.discrepancies.length ? `
            <div>
              <div style="font-size:12px;font-weight:600;color:var(--fg-secondary);margin-bottom:6px">Reported Total ≠ Branch Sum (${meta.discrepancies.length} rows)</div>
              <div class="table-scroll" style="margin:0">
                <table class="data-table">
                  <thead>
                    <tr><th>Company</th><th>Year</th><th class="num">Total</th><th class="num">Sum</th></tr>
                  </thead>
                  <tbody>
                    ${meta.discrepancies
                      .map(
                        (d) => `
                      <tr>
                        <td>${escapeHtml(d.company)}</td>
                        <td>${escapeHtml(d.year)}</td>
                        <td class="num">${d.reported_total}</td>
                        <td class="num">${d.branch_sum}</td>
                      </tr>
                    `
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ""}
        </div>
      </div>
    </section>
  `;

  const loadDrives = async () => {
    const wrap = container.querySelector("#drivesTableWrap");
    const pager = container.querySelector("#drivesPagination");
    const badge = container.querySelector("#drivesCountBadge");
    if (!wrap || !pager) return;

    wrap.innerHTML = `<div style="padding:28px;text-align:center;color:var(--fg-muted)">Loading records…</div>`;
    try {
      const res = await api.drives({
        q: explorerState.q,
        year: explorerState.year,
        group: explorerState.group,
        offered_only: explorerState.offeredOnly ? "true" : "false",
        sort: explorerState.sort,
        limit: explorerState.limit,
        offset: explorerState.offset,
      });

      badge.textContent = `${res.total.toLocaleString()} matching row${res.total === 1 ? "" : "s"}`;

      if (!res.items.length) {
        wrap.innerHTML = `<div class="empty-state"><p>No drives match your current filters.</p></div>`;
        pager.innerHTML = `<span>Showing 0 records</span><span></span>`;
        return;
      }

      wrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Company</th>
              <th>Year</th>
              <th>Group</th>
              <th class="num">LPA</th>
              <th class="num">Offers</th>
              <th class="num">CE</th>
              <th class="num">E&amp;TC</th>
              <th class="num">IT</th>
              <th class="num">PG</th>
            </tr>
          </thead>
          <tbody>
            ${res.items
              .map(
                (r) => `
              <tr class="clickable" data-drive-base="${escapeHtml(r.base)}" data-drive-year="${escapeHtml(r.year)}" title="Ask AI about ${escapeHtml(r.company)} (${escapeHtml(r.year)})">
                <td><strong>${escapeHtml(r.company)}</strong></td>
                <td><span class="pill pill-neutral">${escapeHtml(r.year)}</span></td>
                <td><span class="pill ${r.group === "I" ? "pill-blue" : "pill-neutral"}">${escapeHtml(r.group || "-")}</span></td>
                <td class="num">${r.lpa > 0 ? `₹${r.lpa.toFixed(2)}` : "—"}</td>
                <td class="num"><strong>${r.total}</strong></td>
                <td class="num" style="color:var(--fg-muted)">${r.ce}</td>
                <td class="num" style="color:var(--fg-muted)">${r.entc}</td>
                <td class="num" style="color:var(--fg-muted)">${r.it}</td>
                <td class="num" style="color:var(--fg-muted)">${r.pg}</td>
              </tr>
            `
              )
              .join("")}
          </tbody>
        </table>
      `;

      wrap.querySelectorAll("[data-drive-base]").forEach((row) => {
        row.addEventListener("click", () => {
          if (!onAskQuestion) return;
          const comp = row.getAttribute("data-drive-base");
          const yr = row.getAttribute("data-drive-year");
          onAskQuestion(`How many students did ${comp} recruit in ${yr}?`);
        });
      });

      const start = res.offset + 1;
      const end = Math.min(res.offset + res.items.length, res.total);
      const hasPrev = res.offset > 0;
      const hasNext = res.offset + res.items.length < res.total;

      pager.innerHTML = `
        <span class="tabular">Showing ${start}–${end} of ${res.total.toLocaleString()}</span>
        <div style="display:flex;gap:8px">
          <button id="drivesPrevBtn" class="btn btn-secondary btn-sm" type="button" ${hasPrev ? "" : "disabled"}>${icon("chevronLeft", 14)} Prev</button>
          <button id="drivesNextBtn" class="btn btn-secondary btn-sm" type="button" ${hasNext ? "" : "disabled"}>Next ${icon("chevronRight", 14)}</button>
        </div>
      `;

      pager.querySelector("#drivesPrevBtn")?.addEventListener("click", () => {
        explorerState.offset = Math.max(0, explorerState.offset - explorerState.limit);
        loadDrives();
      });
      pager.querySelector("#drivesNextBtn")?.addEventListener("click", () => {
        explorerState.offset += explorerState.limit;
        loadDrives();
      });
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state"><p style="color:var(--danger)">${escapeHtml(err.message)}</p></div>`;
    }
  };

  container.querySelector("#driveSearchInput")?.addEventListener("input", (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      explorerState.q = e.target.value;
      explorerState.offset = 0;
      loadDrives();
    }, 220);
  });

  container.querySelector("#driveYearFilter")?.addEventListener("change", (e) => {
    explorerState.year = e.target.value;
    explorerState.offset = 0;
    loadDrives();
  });

  container.querySelector("#driveGroupFilter")?.addEventListener("change", (e) => {
    explorerState.group = e.target.value;
    explorerState.offset = 0;
    loadDrives();
  });

  container.querySelector("#driveSortSelect")?.addEventListener("change", (e) => {
    explorerState.sort = e.target.value;
    explorerState.offset = 0;
    loadDrives();
  });

  container.querySelector("#driveOfferedOnly")?.addEventListener("change", (e) => {
    explorerState.offeredOnly = e.target.checked;
    explorerState.offset = 0;
    loadDrives();
  });

  loadDrives();
}
