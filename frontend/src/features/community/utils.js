export const COMMUNITY_CATEGORIES = [
  { key: 'all', label: 'All Topics' },
  { key: 'general', label: 'General' },
  { key: 'academics', label: 'Academics' },
  { key: 'courses', label: 'Courses & Faculty' },
  { key: 'campus_life', label: 'Campus Life' },
  { key: 'questions', label: 'Q&A / Advice' },
  { key: 'announcements', label: 'Announcements' },
]

export const CATEGORY_STYLES = {
  general: { bg: '#f1f5f9', text: '#334155', border: '#cbd5e1' },
  academics: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  courses: { bg: '#eef2ff', text: '#4338ca', border: '#c7d2fe' },
  campus_life: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
  questions: { bg: '#fff7ed', text: '#c2410c', border: '#fed7aa' },
  announcements: { bg: '#fef2f2', text: '#b91c1c', border: '#fecaca' },
}

export function formatRelativeTime(isoString) {
  if (!isoString) return ''
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''

  const diffSeconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000))
  if (diffSeconds < 60) return 'just now'
  const mins = Math.floor(diffSeconds / 60)
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function authorInitials(author) {
  const label = author?.name || author?.username || 'U'
  return label.slice(0, 2).toUpperCase()
}
