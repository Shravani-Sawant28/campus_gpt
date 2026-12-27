/**
 * Client-side persistence for conversations, theme, sidebar state & preferences.
 */
const KEYS = {
  CODE: "pict_wi_access_code",
  THEME: "pict_wi_theme",
  SIDEBAR: "pict_wi_sidebar_collapsed",
  CONVERSATIONS: "pict_wi_conversations_v1",
  PREFS: "pict_wi_prefs_v1",
};

const DEFAULT_PREFS = {
  showCitations: true,
  showInlineVisuals: true,
  enterToSend: true,
};

export function getAccessCode() {
  try {
    return sessionStorage.getItem(KEYS.CODE) || "";
  } catch {
    return "";
  }
}

export function setAccessCode(code) {
  try {
    if (code) sessionStorage.setItem(KEYS.CODE, code);
    else sessionStorage.removeItem(KEYS.CODE);
  } catch {}
}

export function getThemePref() {
  try {
    return localStorage.getItem(KEYS.THEME) || "light";
  } catch {
    return "light";
  }
}

export function setThemePref(pref) {
  try {
    localStorage.setItem(KEYS.THEME, pref);
  } catch {}
}

export function getSidebarCollapsed() {
  try {
    return localStorage.getItem(KEYS.SIDEBAR) === "1";
  } catch {
    return false;
  }
}

export function setSidebarCollapsed(collapsed) {
  try {
    localStorage.setItem(KEYS.SIDEBAR, collapsed ? "1" : "0");
  } catch {}
}

export function getPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEYS.PREFS) || "{}");
    return { ...DEFAULT_PREFS, ...raw };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function setPrefs(next) {
  try {
    localStorage.setItem(KEYS.PREFS, JSON.stringify({ ...DEFAULT_PREFS, ...next }));
  } catch {}
}

export function loadConversations() {
  try {
    const data = JSON.parse(localStorage.getItem(KEYS.CONVERSATIONS) || "[]");
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function saveConversations(list) {
  try {
    localStorage.setItem(KEYS.CONVERSATIONS, JSON.stringify(list.slice(0, 50)));
  } catch {}
}

export function clearConversations() {
  try {
    localStorage.removeItem(KEYS.CONVERSATIONS);
  } catch {}
}
