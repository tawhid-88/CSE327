const ADMIN_USERS = '/api/accounts/admin/users'

export async function listUsers({ search = '', noId = false, hasRequest = false, page = 1 }, signal) {
  const query = new URLSearchParams({ page: String(page) })
  if (search) query.set('search', search)
  if (noId) query.set('no_id', '1')
  if (hasRequest) query.set('has_request', '1')
  const res = await fetch(`${ADMIN_USERS}/?${query}`, { signal })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || data.error || 'Could not load users.')
  return data
}

export async function updateUser(id, changes) {
  const res = await fetch(`${ADMIN_USERS}/${id}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || data.detail || 'Could not save.')
  return data
}

export async function answerUsernameRequest(id, action) {
  const res = await fetch(`${ADMIN_USERS}/${id}/username-request/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || data.detail || 'Could not answer the request.')
  return data
}

export async function deleteUser(id) {
  const res = await fetch(`${ADMIN_USERS}/${id}/`, { method: 'DELETE' })
  if (res.status === 204) return true
  const data = await res.json().catch(() => ({}))
  throw new Error(data.error || data.detail || 'Could not delete the account.')
}
