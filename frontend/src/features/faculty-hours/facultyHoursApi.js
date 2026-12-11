const BASE_URL = '/api/faculty-hours';

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'include',
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.detail || data.error || 'Request failed. Please try again.');
  }
  return data;
}

export function fetchFacultyMe({ signal } = {}) {
  return requestJson(`${BASE_URL}/me/`, { signal });
}

export function fetchFacultyDepartments({ includeAllAcademic = false, signal } = {}) {
  const params = new URLSearchParams();
  if (includeAllAcademic) params.set('include_all_academic', '1');
  const query = params.toString();
  return requestJson(`${BASE_URL}/departments/${query ? `?${query}` : ''}`, { signal });
}

export function fetchFacultyDirectory({
  search = '',
  department = '',
  includeInactive = false,
  signal,
} = {}) {
  const params = new URLSearchParams();
  if (search && search.trim()) params.set('search', search.trim());
  if (department && department !== 'all') params.set('department', String(department));
  if (includeInactive) params.set('include_inactive', '1');
  const query = params.toString();
  return requestJson(`${BASE_URL}/faculty/${query ? `?${query}` : ''}`, { signal });
}

export function updateMyOfficeInfo(payload) {
  return requestJson(`${BASE_URL}/me/office/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function createFacultyEntry(payload) {
  return requestJson(`${BASE_URL}/faculty/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function updateFacultyEntry(id, payload) {
  return requestJson(`${BASE_URL}/faculty/${id}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function deactivateFacultyEntry(id) {
  return requestJson(`${BASE_URL}/faculty/${id}/`, {
    method: 'DELETE',
  });
}

export function fetchLinkableUsers({ search = '', signal } = {}) {
  const params = new URLSearchParams();
  if (search && search.trim()) params.set('search', search.trim());
  const query = params.toString();
  return requestJson(`${BASE_URL}/admin/users/${query ? `?${query}` : ''}`, { signal });
}
