const BASE_URL = '/api/pabx';

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'include',
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.detail || data.error || 'Failed to load PABX directory.');
  }
  return data;
}

export function fetchDepartments({ category = '', signal } = {}) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  const query = params.toString();
  return requestJson(`${BASE_URL}/departments/${query ? `?${query}` : ''}`, { signal });
}

export function fetchContacts({ search = '', department = '', category = '', signal } = {}) {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (department) params.set('department', String(department));
  if (category) params.set('category', category);
  const query = params.toString();
  return requestJson(`${BASE_URL}/contacts/${query ? `?${query}` : ''}`, { signal });
}
