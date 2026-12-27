/**
 * PICT Website Intelligence — Main Application Controller
 */
import { api } from "./api.js";
import { bindChartTooltips, renderBarChart, renderLineChart } from "./charts.js";
import { icon } from "./icons.js";
import { escapeHtml, renderMarkdown } from "./markdown.js";
import {
  clearConversations,
  getAccessCode,
  getPrefs,
  getSidebarCollapsed,
  getThemePref,
  loadConversations,
  saveConversations,
  setAccessCode,
  setSidebarCollapsed,
  setThemePref,
} from "./storage.js";
import { renderAnalytics } from "./views/analytics.js";
import { renderSettings } from "./views/settings.js";
import { renderSources } from "./views/sources.js";

const $ = (id) => document.getElementById(id);

const STARTER_PROMPTS = [
  {
    category: "Company Lookup",
    ic: "building",
    q: "How many students did Barclays recruit in 2025-26?",
  },
  {
    category: "Top Recruiters",
    ic: "award",
    q: "Which company made the most offers in 2025-26?",
  },
  {
    category: "Package Stats",
    ic: "trendingUp",
    q: "What was the average package in 2023-24?",
  },
  {
    category: "Multi-Year View",
    ic: "barChart",
    q: "Compare Deutsche Bank placements across available years.",
  },
];

let appState = {
  view: "chat",
  conversations: loadConversations(),
  activeConvId: null,
  busy: false,
  authRequired: true,
  prefs: getPrefs(),
  citationContext: null,
  confirmResolve: null,
};

/* ==========================================================================
   Theme Management
   ========================================================================== */

function resolveDark(pref) {
  if (pref === "dark") return true;
  if (pref === "light") return false;
  return Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
}

function applyTheme(pref = getThemePref()) {
  const isDark = resolveDark(pref);
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  const ic = icon(isDark ? "sun" : "moon", 16);
  const gBtn = $("gateThemeToggle");
  const sBtn = $("sidebarThemeToggle");
  if (gBtn) gBtn.innerHTML = ic;
  if (sBtn) sBtn.innerHTML = ic;
}

function toggleThemeQuick() {
  const current = document.documentElement.getAttribute("data-theme");
  const next = current === "dark" ? "light" : "dark";
  setThemePref(next);
  applyTheme(next);
}

/* ==========================================================================
   Toasts & Modals
   ========================================================================== */

function toast(message) {
  const stack = $("toastStack");
  if (!stack) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(4px)";
    el.style.transition = "opacity 0.2s, transform 0.2s";
    setTimeout(() => el.remove(), 220);
  }, 2400);
}

function openCitationModal(source) {
  appState.citationContext = source;
  const typeMap = {
    year_summary: "Year Summary Record",
    company_summary: "Company Summary Record",
    drive: "Individual Drive Record",
  };
  $("citationModalType").textContent = typeMap[source.type] || "Source Record";
  $("citationModalTitle").textContent = source.label || "Source";

  const body = $("citationModalBody");
  const metaPills = [];
  if (source.year) metaPills.push(`<span class="pill pill-neutral">Year: ${escapeHtml(source.year)}</span>`);
  if (source.offers !== undefined) metaPills.push(`<span class="pill pill-blue">${source.offers} offer${source.offers === 1 ? "" : "s"}</span>`);
  if (source.lpa !== undefined && source.lpa > 0) metaPills.push(`<span class="pill pill-green">₹${source.lpa.toFixed(2)} LPA</span>`);

  body.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">${metaPills.join("")}</div>
    <p style="font-size:12.5px;color:var(--fg-muted)">Exact context line passed to the AI model from <code>pict_placements_2017_to_2026.csv</code>:</p>
    <div class="modal-record-box">${escapeHtml(source.detail || "")}</div>
  `;
  $("citationModal").hidden = false;
}

function closeCitationModal() {
  $("citationModal").hidden = true;
}

function openConfirm({ title, message, confirmText = "Confirm" }) {
  $("confirmModalTitle").textContent = title;
  $("confirmModalBody").textContent = message;
  $("confirmOkBtn").textContent = confirmText;
  $("confirmModal").hidden = false;
  return new Promise((resolve) => {
    appState.confirmResolve = resolve;
  });
}

function resolveConfirm(result) {
  $("confirmModal").hidden = true;
  if (appState.confirmResolve) {
    appState.confirmResolve(result);
    appState.confirmResolve = null;
  }
}

/* ==========================================================================
   Icons & Static Chrome Hydration
   ========================================================================== */

function hydrateIcons() {
  document.querySelectorAll("[data-icon]").forEach((el) => {
    const name = el.getAttribute("data-icon");
    el.innerHTML = icon(name, 16);
  });
  $("gateLockIcon").innerHTML = icon("lock", 15);
  $("gateArrowIcon").innerHTML = icon("arrowRight", 16);
  $("toggleCodeVis").innerHTML = icon("eye", 15);
  $("newChatIcon").innerHTML = icon("plus", 16);
  $("sidebarCollapseBtn").innerHTML = icon("panelLeftClose", 16);
  $("expandSidebarBtn").innerHTML = icon("panelLeftOpen", 16);
  $("mobileMenuBtn").innerHTML = icon("menu", 18);
  $("welcomeSparkIcon").innerHTML = icon("sparkles", 14);
  $("welcomeInfoIcon").innerHTML = icon("info", 14);
  $("sendBtn").innerHTML = icon("arrowUp", 17, 2.2);
  $("citationModalClose").innerHTML = icon("x", 16);
  $("confirmModalClose").innerHTML = icon("x", 16);
  $("topbarAnalyticsBtn").innerHTML = `${icon("barChart", 14)}<span>Analytics</span>`;
  $("topbarNewChatBtn").innerHTML = `${icon("plus", 14)}<span>New Chat</span>`;
}

function renderStarterCards() {
  const grid = $("starterGrid");
  grid.innerHTML = STARTER_PROMPTS.map(
    (s) => `
    <button type="button" class="starter-card" data-starter-q="${escapeHtml(s.q)}">
      <div class="starter-card-top">${icon(s.ic, 14)}<span>${escapeHtml(s.category)}</span></div>
      <div class="starter-card-q">${escapeHtml(s.q)}</div>
    </button>
  `
  ).join("");
  grid.querySelectorAll("[data-starter-q]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sendQuestion(btn.getAttribute("data-starter-q"));
    });
  });
}

/* ==========================================================================
   Landing / Access Gate
   ========================================================================== */

function showWorkspace(loggedIn) {
  $("gate").hidden = loggedIn;
  $("workspace").hidden = !loggedIn;
  if (loggedIn) {
    renderConversationList();
    renderActiveConversation();
    switchView(appState.view);
    updateHealthStatus();
  }
}

async function verifyCode(code, isInitial = false) {
  const errorEl = $("gateError");
  const hintEl = $("gateHint");
  const submitBtn = $("gateSubmit");
  errorEl.textContent = "";

  if (!isInitial) {
    submitBtn.disabled = true;
    submitBtn.querySelector(".btn-label").textContent = "Verifying…";
  }

  try {
    const res = await api.checkCode(code);
    appState.authRequired = Boolean(res.auth_required);

    if (!res.auth_required) {
      hintEl.hidden = false;
      hintEl.textContent = "Local preview mode active — no ACCESS_CODE is set in .env, so you can continue directly.";
      if (isInitial) {
        // Show the polished landing screen until the user clicks Continue
        submitBtn.querySelector(".btn-label").textContent = "Enter Workspace";
        return;
      }
    }

    setAccessCode(code);
    showWorkspace(true);
    $("chatInput").focus();
  } catch (err) {
    if (err.status === 401) {
      if (!isInitial) errorEl.textContent = "Invalid access code. Please check your invitation and try again.";
    } else {
      errorEl.textContent = err.message || "Cannot reach the server.";
    }
    showWorkspace(false);
  } finally {
    if (!isInitial) {
      submitBtn.disabled = false;
      submitBtn.querySelector(".btn-label").textContent = appState.authRequired
        ? "Verify & Continue"
        : "Enter Workspace";
    }
  }
}

async function updateHealthStatus() {
  const dot = $("apiStatusDot");
  const text = $("apiStatusText");
  try {
    const h = await api.health();
    dot.className = h.model_configured ? "status-dot" : "status-dot warning";
    text.textContent = h.model_configured ? `${h.records} rows live` : "Check .env";
  } catch {
    dot.className = "status-dot offline";
    text.textContent = "Offline";
  }
}

/* ==========================================================================
   Navigation & Sidebar
   ========================================================================== */

function closeMobileSidebar() {
  $("sidebar").classList.remove("mobile-open");
  $("sidebarBackdrop").hidden = true;
}

function updateTopbar() {
  const titleEl = $("topbarTitle");
  const metaEl = $("topbarMeta");
  const showChatBtns = appState.view === "chat";
  $("topbarAnalyticsBtn").hidden = !showChatBtns;

  if (appState.view === "chat") {
    const conv = getActiveConversation();
    titleEl.textContent = conv ? conv.title : "New conversation";
    metaEl.textContent = "Grounded in 2017–2026 PICT placement records";
  } else if (appState.view === "analytics") {
    titleEl.textContent = "Placement Analytics";
    metaEl.textContent = "Live year-wise trends & branch comparisons";
  } else if (appState.view === "sources") {
    titleEl.textContent = "Data Sources";
    metaEl.textContent = "Indexed records, schema & coverage";
  } else if (appState.view === "settings") {
    titleEl.textContent = "Settings";
    metaEl.textContent = "Appearance, preferences & system status";
  }
}

function switchView(viewName, options = {}) {
  appState.view = viewName;
  closeMobileSidebar();

  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-view") === viewName);
  });

  ["chat", "analytics", "sources", "settings"].forEach((v) => {
    const el = $(`view-${v}`);
    el.hidden = v !== viewName;
    el.classList.toggle("active", v === viewName);
  });

  updateTopbar();

  if (viewName === "analytics") {
    renderAnalytics($("analyticsContainer"), {
      onAskQuestion: (q) => {
        startNewChat();
        sendQuestion(q);
      },
      onNavigateSources: () => switchView("sources"),
    });
  } else if (viewName === "sources") {
    renderSources($("sourcesContainer"), {
      prefilter: options.prefilter || null,
      onAskQuestion: (q) => {
        startNewChat();
        sendQuestion(q);
      },
    });
  } else if (viewName === "settings") {
    renderSettings($("settingsContainer"), {
      onThemeChange: (next) => {
        setThemePref(next);
        applyTheme(next);
      },
      onPrefsChange: (next) => {
        appState.prefs = next;
        renderActiveConversation();
      },
      onClearHistory: () => {
        appState.conversations = [];
        appState.activeConvId = null;
        clearConversations();
        renderConversationList();
        renderActiveConversation();
        toast("Conversation history cleared");
      },
      onExportHistory: () => {
        const blob = new Blob([JSON.stringify(appState.conversations, null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `pict-intelligence-chats-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        toast("Conversations exported");
      },
      onLock: () => {
        setAccessCode("");
        $("accessCodeInput").value = "";
        showWorkspace(false);
        verifyCode("", true);
      },
      toast,
      confirm: openConfirm,
    });
  } else {
    $("chatInput").focus();
  }
}

/* ==========================================================================
   Conversations & History
   ========================================================================== */

function getActiveConversation() {
  return appState.conversations.find((c) => c.id === appState.activeConvId) || null;
}

function formatRelTime(ts) {
  const diff = Math.floor((Date.now() - ts) / 1000);
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function startNewChat() {
  appState.activeConvId = null;
  appState.busy = false;
  updateSendButton();
  switchView("chat");
  renderConversationList();
  renderActiveConversation();
  $("chatInput").focus();
}

function renderConversationList() {
  const listEl = $("conversationList");
  const countEl = $("historyCount");
  countEl.textContent = String(appState.conversations.length);

  if (!appState.conversations.length) {
    listEl.innerHTML = `<div class="conv-empty">No previous conversations yet.</div>`;
    return;
  }

  const sorted = [...appState.conversations].sort((a, b) => b.updatedAt - a.updatedAt);
  listEl.innerHTML = sorted
    .map(
      (c) => `
    <div class="conv-item ${c.id === appState.activeConvId ? "active" : ""}" data-conv-id="${escapeHtml(c.id)}" role="button" tabindex="0">
      <div class="conv-item-main">
        <span class="conv-title">${escapeHtml(c.title)}</span>
        <span class="conv-time">${escapeHtml(formatRelTime(c.updatedAt))}</span>
      </div>
      <button type="button" class="conv-delete-btn" data-delete-conv="${escapeHtml(c.id)}" title="Delete conversation" aria-label="Delete conversation">
        ${icon("trash", 13)}
      </button>
    </div>
  `
    )
    .join("");

  listEl.querySelectorAll("[data-conv-id]").forEach((row) => {
    const id = row.getAttribute("data-conv-id");
    const openConv = () => {
      appState.activeConvId = id;
      switchView("chat");
      renderConversationList();
      renderActiveConversation();
    };
    row.addEventListener("click", (e) => {
      if (e.target.closest("[data-delete-conv]")) return;
      openConv();
    });
    row.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openConv();
      }
    });
  });

  listEl.querySelectorAll("[data-delete-conv]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = btn.getAttribute("data-delete-conv");
      appState.conversations = appState.conversations.filter((c) => c.id !== id);
      if (appState.activeConvId === id) appState.activeConvId = null;
      saveConversations(appState.conversations);
      renderConversationList();
      renderActiveConversation();
      toast("Conversation deleted");
    });
  });
}

/* ==========================================================================
   Message Rendering (Markdown, Inline Charts, Citations)
   ========================================================================== */

function buildInlineVisualHtml(visual) {
  if (!visual || !appState.prefs.showInlineVisuals) return "";

  if (visual.kind === "company_trend" && Array.isArray(visual.points)) {
    const labels = visual.points.map((p) => p.year);
    const values = visual.points.map((p) => p.offers);
    const chart = renderLineChart({
      labels,
      primary: values,
      primaryLabel: `${visual.company} offers`,
      unit: "offers",
      height: 185,
    });
    return `
      <div class="inline-visual-card">
        <div class="inline-visual-head">
          <span class="inline-visual-title">${escapeHtml(visual.title)}</span>
          <span class="inline-visual-sub">${escapeHtml(visual.subtitle)}</span>
        </div>
        ${chart}
      </div>
    `;
  }

  if (visual.kind === "year_snapshot" && Array.isArray(visual.bars) && visual.bars.length) {
    const chart = renderBarChart({
      items: visual.bars.map((b) => ({ label: b.label, value: b.value })),
      height: 185,
      color: "var(--chart-1)",
      unit: "offers",
    });
    return `
      <div class="inline-visual-card">
        <div class="inline-visual-head">
          <span class="inline-visual-title">${escapeHtml(visual.title)}</span>
          <span class="inline-visual-sub">${escapeHtml(visual.subtitle)}</span>
        </div>
        ${chart}
      </div>
    `;
  }

  return "";
}

function buildSourcesHtml(sources, expanded = false) {
  if (!appState.prefs.showCitations || !Array.isArray(sources) || !sources.length) return "";
  const limit = expanded ? sources.length : 5;
  const visible = sources.slice(0, limit);
  const remaining = sources.length - visible.length;

  return `
    <div class="sources-block">
      <div class="sources-label">${icon("fileText", 12)} <span>Sources (${sources.length})</span></div>
      <div class="source-chips">
        ${visible
          .map(
            (s, idx) => `
          <button type="button" class="source-chip" data-source-idx="${idx}" title="${escapeHtml(s.label)}">
            <span class="source-chip-index">${idx + 1}</span>
            <span class="source-chip-text">${escapeHtml(s.label)}</span>
          </button>
        `
          )
          .join("")}
        ${remaining > 0 ? `<button type="button" class="source-chip source-chip-more" data-expand-sources="1">+${remaining} more</button>` : ""}
      </div>
    </div>
  `;
}

function createMessageElement(msg, msgIndex, conv) {
  const row = document.createElement("div");
  row.className = `msg-row ${msg.role}`;

  if (msg.role === "user") {
    row.innerHTML = `
      <div class="user-bubble">${escapeHtml(msg.content)}</div>
      <span class="msg-timestamp">${escapeHtml(formatRelTime(msg.ts || Date.now()))}</span>
    `;
    return row;
  }

  // Assistant message
  if (msg.loading) {
    row.innerHTML = `
      <div class="ai-block">
        <div class="ai-avatar">${icon("sparkles", 14)}</div>
        <div class="ai-content">
          <div class="ai-header">PICT Intelligence <span class="ai-header-badge">RAG</span></div>
          <div class="typing-indicator">
            <span class="typing-dots"><span></span><span></span><span></span></span>
            <span>Retrieving placement records and composing answer…</span>
          </div>
        </div>
      </div>
    `;
    return row;
  }

  if (msg.error) {
    row.innerHTML = `
      <div class="ai-block">
        <div class="ai-avatar" style="color:var(--danger);border-color:var(--danger-border);background:var(--danger-soft)">${icon("alertTriangle", 14)}</div>
        <div class="ai-content">
          <div class="ai-header">PICT Intelligence</div>
          <div class="callout callout-error">
            <span class="callout-icon">${icon("alertTriangle", 15)}</span>
            <span>${escapeHtml(msg.content)}</span>
          </div>
          <div class="msg-actions">
            <button type="button" class="msg-action-btn" data-retry-idx="${msgIndex}">${icon("refresh", 13)} Retry</button>
          </div>
        </div>
      </div>
    `;
    row.querySelector("[data-retry-idx]")?.addEventListener("click", () => {
      const prevUser = conv?.messages[msgIndex - 1];
      if (prevUser && prevUser.role === "user") {
        sendQuestion(prevUser.content, { retry: true });
      }
    });
    return row;
  }

  const missingNotice =
    Array.isArray(msg.missingYears) && msg.missingYears.length
      ? `<div class="callout callout-warning">
          <span class="callout-icon">${icon("alertTriangle", 15)}</span>
          <span><strong>Unavailable data:</strong> No placement records exist for <strong>${escapeHtml(msg.missingYears.join(", "))}</strong> in the indexed CSV dataset.</span>
        </div>`
      : "";

  const visualHtml = buildInlineVisualHtml(msg.visual);
  const sourcesHtml = buildSourcesHtml(msg.sources, false);

  row.innerHTML = `
    <div class="ai-block">
      <div class="ai-avatar">${icon("sparkles", 14)}</div>
      <div class="ai-content">
        <div class="ai-header">PICT Intelligence <span class="ai-header-badge">Verified Context</span></div>
        ${missingNotice}
        <div class="markdown-body">${renderMarkdown(msg.content)}</div>
        ${visualHtml}
        ${sourcesHtml}
        <div class="msg-actions">
          <button type="button" class="msg-action-btn" data-copy-msg="1">${icon("copy", 13)} <span>Copy</span></button>
          <button type="button" class="msg-action-btn" data-view-sources="1">${icon("database", 13)} <span>Explore data</span></button>
        </div>
      </div>
    </div>
  `;

  // Bind code-block copy buttons
  row.querySelectorAll("[data-copy-code]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.closest(".code-block-wrap")?.querySelector("code")?.textContent || "";
      navigator.clipboard?.writeText(code).then(() => {
        btn.textContent = "Copied";
        setTimeout(() => (btn.textContent = "Copy"), 1500);
      });
    });
  });

  // Bind copy full answer
  row.querySelector("[data-copy-msg]")?.addEventListener("click", (e) => {
    const btn = e.currentTarget;
    navigator.clipboard?.writeText(msg.content).then(() => {
      btn.querySelector("span").textContent = "Copied";
      toast("Answer copied to clipboard");
      setTimeout(() => (btn.querySelector("span").textContent = "Copy"), 1500);
    });
  });

  row.querySelector("[data-view-sources]")?.addEventListener("click", () => {
    const first = msg.sources?.find((s) => s.company || s.year);
    switchView("sources", {
      prefilter: first ? { company: first.company || "", year: first.year || "all" } : null,
    });
  });

  const bindSourceClicks = () => {
    row.querySelectorAll("[data-source-idx]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const s = msg.sources[Number(chip.getAttribute("data-source-idx"))];
        if (s) openCitationModal(s);
      });
    });
    row.querySelector("[data-expand-sources]")?.addEventListener("click", () => {
      const wrap = row.querySelector(".sources-block");
      if (wrap) {
        wrap.outerHTML = buildSourcesHtml(msg.sources, true);
        bindSourceClicks();
      }
    });
  };
  bindSourceClicks();
  bindChartTooltips(row);

  return row;
}

function renderActiveConversation() {
  const conv = getActiveConversation();
  const welcome = $("welcomeState");
  const list = $("messageList");

  updateTopbar();

  if (!conv || !conv.messages.length) {
    welcome.hidden = false;
    list.hidden = true;
    list.innerHTML = "";
    return;
  }

  welcome.hidden = true;
  list.hidden = false;
  list.replaceChildren();
  conv.messages.forEach((m, idx) => {
    list.appendChild(createMessageElement(m, idx, conv));
  });
  scrollChatToBottom();
}

function scrollChatToBottom() {
  const scroller = $("chatScroll");
  requestAnimationFrame(() => {
    scroller.scrollTop = scroller.scrollHeight;
  });
}

/* ==========================================================================
   Sending Questions
   ========================================================================== */

function autoResizeInput() {
  const input = $("chatInput");
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 150)}px`;
  const len = input.value.length;
  const counter = $("charCount");
  counter.textContent = `${len} / 300`;
  counter.classList.toggle("near-limit", len >= 260);
  updateSendButton();
}

function updateSendButton() {
  const len = $("chatInput").value.trim().length;
  $("sendBtn").disabled = appState.busy || len < 3;
}

async function sendQuestion(rawText, { retry = false } = {}) {
  const question = String(rawText || "").trim();
  if (appState.busy || question.length < 3) return;

  if (appState.view !== "chat") switchView("chat");

  let conv = getActiveConversation();
  if (!conv) {
    conv = {
      id: `conv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: question.length > 48 ? `${question.slice(0, 48)}…` : question,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [],
    };
    appState.conversations.unshift(conv);
    appState.activeConvId = conv.id;
  }

  if (retry && conv.messages.length && conv.messages[conv.messages.length - 1].error) {
    conv.messages.pop();
  } else {
    conv.messages.push({ role: "user", content: question, ts: Date.now() });
  }

  const pendingMsg = { role: "assistant", loading: true, ts: Date.now() };
  conv.messages.push(pendingMsg);
  conv.updatedAt = Date.now();

  appState.busy = true;
  $("chatInput").value = "";
  autoResizeInput();
  renderConversationList();
  renderActiveConversation();

  const targetConvId = conv.id;

  try {
    const data = await api.ask(question);
    const targetConv = appState.conversations.find((c) => c.id === targetConvId);
    if (!targetConv) return;
    targetConv.messages.pop(); // remove loading placeholder
    targetConv.messages.push({
      role: "assistant",
      content: data.answer,
      sources: data.sources || [],
      missingYears: data.missing_years || [],
      visual: data.visual || null,
      ts: Date.now(),
    });
    targetConv.updatedAt = Date.now();
    saveConversations(appState.conversations);
    if (appState.activeConvId === targetConvId) renderActiveConversation();
    renderConversationList();
  } catch (err) {
    const targetConv = appState.conversations.find((c) => c.id === targetConvId);
    if (!targetConv) return;
    targetConv.messages.pop();
    targetConv.messages.push({
      role: "assistant",
      error: true,
      content: err.message || "Could not get an answer. Please try again.",
      ts: Date.now(),
    });
    if (appState.activeConvId === targetConvId) renderActiveConversation();
  } finally {
    appState.busy = false;
    updateSendButton();
  }
}

/* ==========================================================================
   Event Wiring & Initialization
   ========================================================================== */

function bindEvents() {
  // Theme toggles
  $("gateThemeToggle").addEventListener("click", toggleThemeQuick);
  $("sidebarThemeToggle").addEventListener("click", toggleThemeQuick);

  // Access code visibility toggle
  $("toggleCodeVis").addEventListener("click", () => {
    const input = $("accessCodeInput");
    const isPw = input.type === "password";
    input.type = isPw ? "text" : "password";
    $("toggleCodeVis").innerHTML = icon(isPw ? "eyeOff" : "eye", 15);
  });

  // Landing form submit
  $("gateForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const code = $("accessCodeInput").value.trim();
    if (appState.authRequired && !code) {
      $("gateError").textContent = "Please enter your access code.";
      $("accessCodeInput").focus();
      return;
    }
    verifyCode(code, false);
  });

  // Sidebar collapse & mobile drawer
  const sidebar = $("sidebar");
  if (getSidebarCollapsed()) sidebar.classList.add("collapsed");

  $("sidebarCollapseBtn").addEventListener("click", () => {
    sidebar.classList.add("collapsed");
    setSidebarCollapsed(true);
  });
  $("expandSidebarBtn").addEventListener("click", () => {
    sidebar.classList.remove("collapsed");
    setSidebarCollapsed(false);
  });
  $("mobileMenuBtn").addEventListener("click", () => {
    sidebar.classList.add("mobile-open");
    $("sidebarBackdrop").hidden = false;
  });
  $("sidebarBackdrop").addEventListener("click", closeMobileSidebar);

  // Navigation buttons
  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.getAttribute("data-view")));
  });
  $("brandHomeBtn").addEventListener("click", () => switchView("chat"));
  $("newChatBtn").addEventListener("click", startNewChat);
  $("topbarNewChatBtn").addEventListener("click", startNewChat);
  $("topbarAnalyticsBtn").addEventListener("click", () => switchView("analytics"));
  $("statusIndicatorBtn").addEventListener("click", () => switchView("settings"));

  // Composer
  $("chatInput").addEventListener("input", autoResizeInput);
  $("chatInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && appState.prefs.enterToSend) {
      e.preventDefault();
      sendQuestion($("chatInput").value);
    }
  });
  $("sendBtn").addEventListener("click", () => sendQuestion($("chatInput").value));

  // Modals
  $("citationModalClose").addEventListener("click", closeCitationModal);
  $("citationModalOk").addEventListener("click", closeCitationModal);
  $("citationModal").addEventListener("click", (e) => {
    if (e.target === $("citationModal")) closeCitationModal();
  });
  $("citationModalExplore").addEventListener("click", () => {
    const src = appState.citationContext;
    closeCitationModal();
    switchView("sources", {
      prefilter: src ? { company: src.company || "", year: src.year || "all" } : null,
    });
  });

  $("confirmModalClose").addEventListener("click", () => resolveConfirm(false));
  $("confirmCancelBtn").addEventListener("click", () => resolveConfirm(false));
  $("confirmOkBtn").addEventListener("click", () => resolveConfirm(true));
  $("confirmModal").addEventListener("click", (e) => {
    if (e.target === $("confirmModal")) resolveConfirm(false);
  });

  // Global keyboard shortcuts
  window.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (!$("workspace").hidden) startNewChat();
    } else if (e.key === "Escape") {
      closeCitationModal();
      resolveConfirm(false);
      closeMobileSidebar();
    }
  });

  // Listen for OS theme changes when set to system
  window.matchMedia?.("(prefers-color-scheme: dark)")?.addEventListener("change", () => {
    if (getThemePref() === "system") applyTheme("system");
  });
}

function init() {
  applyTheme();
  hydrateIcons();
  renderStarterCards();
  bindEvents();

  const savedCode = getAccessCode();
  verifyCode(savedCode, !savedCode);
}

init();
