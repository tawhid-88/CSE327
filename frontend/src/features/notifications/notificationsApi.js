const BASE = '/api/notifications/'

async function call(path = '', method = 'GET') {
  let res
  try {
    res = await fetch(`${BASE}${path}`, { method, headers: { Accept: 'application/json' } })
  } catch {
    const err = new Error('Could not reach the server.')
    err.status = 0
    throw err
  }
  let data = null
  try {
    data = await res.json()
  } catch {
    /* empty or non-JSON body */
  }
  if (!res.ok) {
    const err = new Error((data && data.detail) || `Request failed (${res.status}).`)
    err.status = res.status
    throw err
  }
  return data
}

export async function fetchUnreadCount() {
  const data = await call('unread-count/')
  return Number(data && data.count) || 0
}

export async function fetchNotifications({ unreadOnly = false } = {}) {
  const data = await call(unreadOnly ? '?unread=1' : '')
  return (data && data.results) || []
}

export function markNotificationRead(id) {
  return call(`${id}/read/`, 'POST')
}

export function markAllNotificationsRead() {
  return call('read-all/', 'POST')
}

export function clearNotifications() {
  return call('clear/', 'POST')
}
