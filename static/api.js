/**
 * Centralized API client for PICT Website Intelligence backend.
 */
import { getAccessCode } from "./storage.js";

async function request(url, options = {}) {
  const code = options.code !== undefined ? options.code : getAccessCode();
  const headers = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(code ? { "X-Access-Code": code } : {}),
    ...(options.headers || {}),
  };

  let res;
  try {
    res = await fetch(url, {
      ...options,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    const err = new Error("Cannot reach the server. Make sure the backend is running.");
    err.status = 0;
    throw err;
  }

  let data = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text };
    }
  }

  if (!res.ok) {
    const message =
      data && typeof data.detail === "string"
        ? data.detail
        : `Request failed (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }

  return data;
}

export const api = {
  health: () => request("/health"),

  checkCode: (code) => request("/check", { code }),

  ask: (question) =>
    request("/ask", {
      method: "POST",
      body: { question },
    }),

  analytics: (year = "all") => {
    const params = year && year !== "all" ? `?year=${encodeURIComponent(year)}` : "";
    return request(`/analytics${params}`);
  },

  sources: () => request("/sources"),

  drives: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
    });
    return request(`/drives?${qs.toString()}`);
  },
};
