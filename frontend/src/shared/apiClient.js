/**
 * Shared API client: ONE place that knows the server address and attaches the JWT.
 *
 * MERGE NOTE: if the main project already has an API client, delete this file and make
 * calendarApi.js use the team's client instead (it only needs get/post/patch + errors).
 */
import { getToken, clearToken } from "./auth";

const BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(status, message, data = null) {
    super(message);
    this.name = "ApiError";
    this.status = status; // 0 = could not reach the server at all
    this.data = data;
  }
}

/** Turn the various error shapes DRF produces into one readable sentence. */
function messageFrom(data, status) {
  if (data && typeof data === "object") {
    if (typeof data.detail === "string") return data.detail;
    const first = Object.entries(data)[0];
    if (first) {
      const [field, value] = first;
      const text = Array.isArray(value) ? value.join(" ") : String(value);
      return field === "non_field_errors" ? text : `${field.replace(/_/g, " ")}: ${text}`;
    }
  }
  if (status === 401) return "Your session has expired. Please sign in again.";
  if (status === 404) return "That item was not found.";
  return `The server returned an error (${status}).`;
}

export async function request(path, { method = "GET", body, query, signal } = {}) {
  const url = BASE_URL
    ? new URL(`${BASE_URL}${path}`)
    : new URL(path, typeof window !== "undefined" ? window.location.origin : "http://localhost:5174");
  Object.entries(query || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, v);
  });

  const headers = { Accept: "application/json" };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let payload;
  if (body instanceof FormData) {
    payload = body; // browser sets the multipart boundary itself
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(url, { method, headers, body: payload, signal, credentials: "include" });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new ApiError(0, "Cannot reach the server. Check your connection and try again.");
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    /* empty or non-JSON body */
  }
  if (!response.ok) {
    if (response.status === 401) clearToken();
    throw new ApiError(response.status, messageFrom(data, response.status), data);
  }
  return data;
}

export const api = {
  get: (path, opts) => request(path, { ...opts, method: "GET" }),
  post: (path, body, opts) => request(path, { ...opts, method: "POST", body }),
  patch: (path, body, opts) => request(path, { ...opts, method: "PATCH", body }),
};
