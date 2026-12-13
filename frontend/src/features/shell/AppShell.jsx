import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../accounts'
import './shell.css'
import NavBar from './components/NavBar'
import ShellIcon from './components/ShellIcon'

const COLLAPSE_KEY = 'shell-nav-collapsed'
const MOBILE_QUERY = '(max-width: 900px)'

// null when the student has never used the toggle.
function readCollapsed() {
  try {
    const saved = window.localStorage.getItem(COLLAPSE_KEY)
    return saved === null ? null : saved === '1'
  } catch {
    return null
  }
}

// The global frame, used by every page.
// One navigation panel everywhere: expanded labels on wide screens, a compact
// labeled rail when the student collapses it, and an off-canvas drawer with a
// top bar on small screens. `sidebar` is a page's own extra panel (AI
// Guidance's chat list); it renders beside the nav on wide screens. On small
// screens that panel becomes a second drawer, opened from the top bar, so it
// does not eat the top half of the screen.
export default function AppShell({ sidebar, sidebarToggleLabel, children }) {
  const { user, checking } = useAuth()
  // Pages that bring their own sidebar (AI Guidance's chat list) start compact
  // so the page is not squeezed between two full-width panels. A saved choice
  // from the toggle always wins.
  const [collapsed, setCollapsed] = useState(() => {
    const saved = readCollapsed()
    return saved === null ? Boolean(sidebar) : saved
  })
  const [drawerOpen, setDrawerOpen] = useState(false)
  // the page's own panel (the chat list), shown as a drawer on small screens
  const [extraOpen, setExtraOpen] = useState(false)

  // Close the drawers when the viewport grows past the breakpoint.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const query = window.matchMedia(MOBILE_QUERY)
    const onChange = (event) => {
      if (!event.matches) {
        setDrawerOpen(false)
        setExtraOpen(false)
      }
    }
    query.addEventListener?.('change', onChange)
    return () => query.removeEventListener?.('change', onChange)
  }, [])

  // Lock the page behind an open drawer and let Escape close it.
  useEffect(() => {
    if (!drawerOpen && !extraOpen) return undefined
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false)
        setExtraOpen(false)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previous
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [drawerOpen, extraOpen])

  if (checking) return null
  if (!user) return <Navigate to="/login" replace />

  function toggleCollapsed() {
    setCollapsed((value) => {
      const next = !value
      try {
        window.localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0')
      } catch {
        /* private mode: keep the in-memory value */
      }
      return next
    })
  }

  return (
    <div
      className={
        'shell-frame' +
        (drawerOpen ? ' shell-drawer-open' : '') +
        (extraOpen ? ' shell-extra-open' : '')
      }
    >
      <header className="shell-topbar">
        <button
          type="button"
          className="shell-menu-btn"
          onClick={() => setDrawerOpen((open) => !open)}
          aria-label={drawerOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={drawerOpen}
          aria-controls="shell-nav"
        >
          <ShellIcon name={drawerOpen ? 'close' : 'menu'} size={22} />
        </button>
        <span className="shell-topbar-brand">CampusConnect</span>
        {sidebar ? (
          <button
            type="button"
            className="shell-menu-btn shell-extra-btn"
            onClick={() => setExtraOpen((open) => !open)}
            aria-label={extraOpen ? 'Close ' + sidebarToggleLabel : 'Open ' + sidebarToggleLabel}
            aria-expanded={extraOpen}
            aria-controls="shell-extra-panel"
          >
            <span className="shell-extra-btn-text">{sidebarToggleLabel}</span>
            <ShellIcon name={extraOpen ? 'close' : 'menu'} size={20} />
          </button>
        ) : null}
      </header>

      <button
        type="button"
        className="shell-scrim"
        aria-label="Close panels"
        tabIndex={drawerOpen || extraOpen ? 0 : -1}
        onClick={() => {
          setDrawerOpen(false)
          setExtraOpen(false)
        }}
      />

      <NavBar
        collapsed={collapsed}
        onToggle={toggleCollapsed}
        onNavigate={() => setDrawerOpen(false)}
      />
      {sidebar ? (
        <div className="shell-extra" id="shell-extra-panel">
          {/* a page may ask to close this panel (for example after choosing a chat) */}
          {typeof sidebar === 'function' ? sidebar({ closeExtra: () => setExtraOpen(false) }) : sidebar}
        </div>
      ) : null}
      <main className="shell-main">{children}</main>
    </div>
  )
}
