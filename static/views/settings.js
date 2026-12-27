/**
 * Settings view: appearance, chat preferences, access control, history & health.
 */
import { api } from "../api.js";
import { icon } from "../icons.js";
import { escapeHtml } from "../markdown.js";
import { getPrefs, getThemePref, loadConversations, setPrefs } from "../storage.js";

export async function renderSettings(
  container,
  { onThemeChange, onPrefsChange, onClearHistory, onExportHistory, onLock, toast, confirm }
) {
  const themePref = getThemePref();
  const prefs = getPrefs();
  const convCount = loadConversations().length;

  let health = null;
  try {
    health = await api.health();
  } catch {}

  container.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-eyebrow">Preferences</div>
        <h1 class="page-title">Settings</h1>
        <p class="page-subtitle">Manage appearance, assistant display options, conversations, and system status.</p>
      </div>
    </div>

    <div class="settings-grid">
      <!-- Appearance -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Appearance</h2>
            <p class="card-subtitle">Customize how PICT Website Intelligence looks on your device</p>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-title">Color Theme</span>
            <span class="setting-desc">Choose light, dark, or match your system appearance automatically.</span>
          </div>
          <div class="segmented" role="radiogroup" aria-label="Theme preference">
            <button type="button" class="seg-btn ${themePref === "light" ? "active" : ""}" data-theme-opt="light">Light</button>
            <button type="button" class="seg-btn ${themePref === "dark" ? "active" : ""}" data-theme-opt="dark">Dark</button>
            <button type="button" class="seg-btn ${themePref === "system" ? "active" : ""}" data-theme-opt="system">System</button>
          </div>
        </div>
      </div>

      <!-- Assistant Display Preferences -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Assistant Experience</h2>
            <p class="card-subtitle">Control how AI answers and citations are presented</p>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-title">Show source citations</span>
            <span class="setting-desc">Display clickable citation pills beneath assistant replies.</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="prefCitations" ${prefs.showCitations ? "checked" : ""}>
            <span class="switch-slider"></span>
          </label>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-title">Show inline placement charts</span>
            <span class="setting-desc">Render mini trend and snapshot charts directly inside relevant replies.</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="prefVisuals" ${prefs.showInlineVisuals ? "checked" : ""}>
            <span class="switch-slider"></span>
          </label>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-title">Enter to send</span>
            <span class="setting-desc">Press Enter to send messages (use Shift+Enter for a newline).</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="prefEnterSend" ${prefs.enterToSend ? "checked" : ""}>
            <span class="switch-slider"></span>
          </label>
        </div>
      </div>

      <!-- Conversation Data -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Conversations &amp; Local Data</h2>
            <p class="card-subtitle">Saved locally in your browser · ${convCount} conversation${convCount === 1 ? "" : "s"}</p>
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-title">Export conversation history</span>
            <span class="setting-desc">Download all saved chats as a JSON file.</span>
          </div>
          <button id="exportHistoryBtn" class="btn btn-secondary btn-sm" type="button" ${convCount === 0 ? "disabled" : ""}>
            ${icon("download", 14)} Export JSON
          </button>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-title">Clear conversation history</span>
            <span class="setting-desc">Permanently remove all previous conversations from this browser.</span>
          </div>
          <button id="clearHistoryBtn" class="btn btn-danger btn-sm" type="button" ${convCount === 0 ? "disabled" : ""}>
            ${icon("trash", 14)} Clear all
          </button>
        </div>
      </div>

      <!-- System & Access -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">System &amp; Access Status</h2>
            <p class="card-subtitle">Live diagnostics from the FastAPI backend</p>
          </div>
          <button id="recheckHealthBtn" class="btn btn-secondary btn-sm" type="button">${icon("refresh", 14)} Refresh</button>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-title">Backend API</span>
            <span class="setting-desc">${health ? `${health.records.toLocaleString()} indexed rows across ${health.years.length} academic years.` : "Unable to reach backend /health endpoint."}</span>
          </div>
          <span class="pill ${health ? "pill-green" : "pill-amber"}">${health ? "Online" : "Offline"}</span>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-title">Model Configuration</span>
            <span class="setting-desc">Reads <code>VELONA_API_KEY</code> and <code>CHAT_MODEL</code> from server <code>.env</code>.</span>
          </div>
          <span class="pill ${health?.model_configured ? "pill-green" : "pill-amber"}">${health?.model_configured ? "Configured" : "Check .env"}</span>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-title">Access Code Gate</span>
            <span class="setting-desc">${health?.auth_required ? "Server enforces X-Access-Code verification." : "Preview mode — set ACCESS_CODE in .env to require a code."}</span>
          </div>
          <span class="pill ${health?.auth_required ? "pill-blue" : "pill-neutral"}">${health?.auth_required ? "Enforced" : "Preview mode"}</span>
        </div>
        <div class="setting-row">
          <div class="setting-info">
            <span class="setting-title">Lock workspace</span>
            <span class="setting-desc">Return to the invitation-only access screen and clear this session token.</span>
          </div>
          <button id="lockWorkspaceBtn" class="btn btn-secondary btn-sm" type="button">
            ${icon("logOut", 14)} Lock
          </button>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll("[data-theme-opt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.getAttribute("data-theme-opt");
      onThemeChange(next);
      container.querySelectorAll("[data-theme-opt]").forEach((b) =>
        b.classList.toggle("active", b.getAttribute("data-theme-opt") === next)
      );
      toast(`Theme set to ${next}`);
    });
  });

  const savePref = (patch) => {
    const next = { ...getPrefs(), ...patch };
    setPrefs(next);
    onPrefsChange(next);
  };

  container.querySelector("#prefCitations")?.addEventListener("change", (e) => {
    savePref({ showCitations: e.target.checked });
  });
  container.querySelector("#prefVisuals")?.addEventListener("change", (e) => {
    savePref({ showInlineVisuals: e.target.checked });
  });
  container.querySelector("#prefEnterSend")?.addEventListener("change", (e) => {
    savePref({ enterToSend: e.target.checked });
  });

  container.querySelector("#exportHistoryBtn")?.addEventListener("click", onExportHistory);
  container.querySelector("#clearHistoryBtn")?.addEventListener("click", async () => {
    const ok = await confirm({
      title: "Clear all conversations?",
      message: "This will permanently remove all previous conversations stored in this browser. This cannot be undone.",
      confirmText: "Clear history",
    });
    if (ok) {
      onClearHistory();
      renderSettings(container, { onThemeChange, onPrefsChange, onClearHistory, onExportHistory, onLock, toast, confirm });
    }
  });

  container.querySelector("#recheckHealthBtn")?.addEventListener("click", () => {
    renderSettings(container, { onThemeChange, onPrefsChange, onClearHistory, onExportHistory, onLock, toast, confirm });
    toast("System status refreshed");
  });

  container.querySelector("#lockWorkspaceBtn")?.addEventListener("click", onLock);
}
