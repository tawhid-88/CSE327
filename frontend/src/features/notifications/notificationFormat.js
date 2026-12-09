// The name shown for each "source" word an app sends with its notification.
export const NOTIFICATION_SOURCES = {
  calendar: 'Calendar & Events',
  community: 'Community',
  lost_found: 'Lost & Found',
  pabx: 'PABX Directory',
  ai_guidance: 'AI Guidance',
  accounts: 'Account',
}

export function sourceLabel(source) {
  return NOTIFICATION_SOURCES[source] || ''
}

export function timeAgo(iso, now = Date.now()) {
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ''
  const seconds = Math.max(0, Math.floor((now - t) / 1000))
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days} d ago`
  return new Date(t).toLocaleDateString()
}

export function badgeText(count) {
  if (!count || count < 1) return ''
  return count > 99 ? '99+' : String(count)
}
