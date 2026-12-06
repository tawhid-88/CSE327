/** All calendar HTTP calls live here. Components never call fetch() directly. */
import { api, request } from "../../shared/apiClient";

const BASE = "/api/calendar";

export const listEvents = ({ start, end, category }, signal) =>
  api.get(`${BASE}/events/`, { query: { start, end, category }, signal });
export const createEvent = (event) => api.post(`${BASE}/events/`, event);

export const listSyncedEvents = ({ page = 1, pageSize = 6, status } = {}, signal) =>
  api.get(`${BASE}/events/synced/`, { query: { page, page_size: pageSize, status }, signal });

export const updateEvent = (id, changes) => api.patch(`${BASE}/events/${id}/`, changes);
export const confirmEvent = (id) => api.post(`${BASE}/events/${id}/confirm/`);
export const rejectEvent = (id) => api.post(`${BASE}/events/${id}/reject/`);

/** `payload` is pasted text or FormData containing an `eml_file` or PDF/image `image_file`. */
export const previewAnnouncement = (payload) => api.post(`${BASE}/announcements/preview/`, payload);
export const importAnnouncement = (payload) => api.post(`${BASE}/announcements/import/`, payload);

export const getSyncStatus = () => api.get(`${BASE}/sync/status/`);
export const runDemoSync = () => api.post(`${BASE}/sync/demo/`);
export const getSampleEmails = () => api.get(`${BASE}/sync/samples/`);

/** Owner (or staff for university events) removes an event. The server answers 204 with no body. */
export const deleteEvent = (id) => request(`${BASE}/events/${id}/`, { method: "DELETE" });
