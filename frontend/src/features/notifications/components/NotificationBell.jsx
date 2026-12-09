import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import useNotifications from '../useNotifications'
import { badgeText, sourceLabel, timeAgo } from '../notificationFormat'
import '../notificationBell.css'

function BellIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  )
}

// Only pages inside the website may be opened from a notification.
export function safeInternalLink(link) {
  return typeof link === 'string' && link.startsWith('/') && !link.startsWith('//')
}

export default function NotificationBell({ variant = 'thin' }) {
  const { count, items, loading, error, loadList, markRead, markAllRead, clearAll } = useNotifications()
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const wrapRef = useRef(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) return undefined
    const onMouseDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false)
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const toggle = () => {
    if (!open) loadList()
    setConfirming(false)
    setOpen((value) => !value)
  }

  const openItem = async (item) => {
    setOpen(false)
    if (!item.is_read) await markRead(item.id)
    if (safeInternalLink(item.link)) navigate(item.link)
  }

  const doClear = async () => {
    setConfirming(false)
    await clearAll()
  }

  const badge = badgeText(count)
  const hasUnreadRow = items.some((n) => !n.is_read)
  const buttonLabel = count > 0 ? `Notifications, ${count} unread` : 'Notifications'
  const isFull = variant === 'full'

  return (
    <div className={`nbell nbell-${isFull ? 'full' : 'thin'}`} ref={wrapRef}>
      <button
        type="button"
        className={isFull ? 'nbell-btn-full' : 'nbell-btn-thin'}
        aria-label={buttonLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Notifications"
        onClick={toggle}
      >
        <span className="nbell-icon">
          <BellIcon />
          {!isFull && badge && <span className="nbell-badge">{badge}</span>}
        </span>
        {isFull && <span className="nbell-label">Notifications</span>}
        {isFull && badge && <span className="nbell-badge nbell-badge-inline">{badge}</span>}
      </button>

      {open && (
        <div className="nbell-panel" role="dialog" aria-label="Notifications">
          <div className="nbell-head">
            <span className="nbell-title">Notifications</span>
            {confirming ? (
              <span className="nbell-confirm">
                <span className="nbell-confirm-text">Delete all?</span>
                <button type="button" className="nbell-confirm-yes" onClick={doClear}>
                  Yes
                </button>
                <button type="button" className="nbell-confirm-keep" onClick={() => setConfirming(false)}>
                  Keep
                </button>
              </span>
            ) : (
              <span className="nbell-actions">
                <button
                  type="button"
                  className="nbell-markall"
                  onClick={markAllRead}
                  disabled={count === 0 && !hasUnreadRow}
                >
                  Mark all read
                </button>
                <button
                  type="button"
                  className="nbell-clear"
                  onClick={() => setConfirming(true)}
                  disabled={count === 0 && items.length === 0}
                >
                  Clear all
                </button>
              </span>
            )}
          </div>
          <div className="nbell-list">
            {error && <div className="nbell-note nbell-error">{error}</div>}
            {loading && items.length === 0 && <div className="nbell-note">Loading...</div>}
            {!loading && !error && items.length === 0 && (
              <div className="nbell-note">No notifications yet.</div>
            )}
            {items.map((n) => {
              const source = sourceLabel(n.source)
              return (
                <button
                  type="button"
                  key={n.id}
                  className={'nbell-item' + (n.is_read ? '' : ' nbell-unread')}
                  onClick={() => openItem(n)}
                >
                  <span className="nbell-item-top">
                    {source && <span className="nbell-source">{source}</span>}
                    <span className="nbell-time">{timeAgo(n.created_at)}</span>
                  </span>
                  <span className="nbell-item-title">{n.title}</span>
                  {n.text && <span className="nbell-item-text">{n.text}</span>}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
