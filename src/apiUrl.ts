const configuredUrl = import.meta.env.VITE_API_BASE_URL?.trim();

export const API_BASE_URL = (
  configuredUrl ?? (import.meta.env.DEV ? "http://127.0.0.1:8787" : "")
).replace(/\/+$/, "");
