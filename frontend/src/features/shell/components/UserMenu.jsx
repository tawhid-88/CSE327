import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AdminOnly, useAuth } from '../../accounts'
import ShellIcon from './ShellIcon'

/**
 * Account button in the navigation panel. When `showName` is true (expanded
 * bar) it renders as a full row with the name and an admin badge; otherwise it
 * is just the avatar. The popup opens to the right of the bar.
 */
export default function UserMenu({ showName = false, onNavigate }) {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)
  const shownName = user?.name || user?.username || ''
  const letter = (shownName[0] || '?').toUpperCase()

  useEffect(() => {
    if (!open) return undefined
    function closeOutside(e) {
      if (!boxRef.current?.contains(e.target)) setOpen(false)
    }
    function closeEscape(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', closeOutside)
    document.addEventListener('keydown', closeEscape)
    return () => {
      document.removeEventListener('mousedown', closeOutside)
      document.removeEventListener('keydown', closeEscape)
    }
  }, [open])

  function handleLogout() {
    setOpen(false)
    logout()
  }

  return (
    <div className={'shell-usermenu' + (showName ? ' shell-usermenu-wide' : '')} ref={boxRef}>
      <button
        type="button"
        className="shell-avatar-btn"
        onClick={() => setOpen((o) => !o)}
        aria-label="Account menu"
        aria-expanded={open}
        title={shownName}
      >
        {user?.picture ? (
          <img className="shell-avatar" src={user.picture} alt="" referrerPolicy="no-referrer" />
        ) : (
          <span className="shell-avatar">{letter}</span>
        )}
        {showName && (
          <span className="shell-avatar-text">
            <span className="shell-user-name">{shownName}</span>
            <AdminOnly>
              <span className="shell-admin-badge">
                <ShellIcon name="shield" size={12} />Admin
              </span>
            </AdminOnly>
          </span>
        )}
      </button>

      {open && (
        <div className="shell-menu">
          <div className="shell-menu-name">
            {shownName}
            <AdminOnly>
              <span className="shell-admin-badge shell-admin-badge-inline">
                <ShellIcon name="shield" size={12} />Admin
              </span>
            </AdminOnly>
          </div>
          <Link to="/profile" className="shell-menu-item" onClick={() => { setOpen(false); onNavigate?.() }}>
            Profile
          </Link>
          <AdminOnly>
            <Link to="/manage-users" className="shell-menu-item" onClick={() => { setOpen(false); onNavigate?.() }}>
              Manage users
            </Link>
          </AdminOnly>
          <button type="button" className="shell-menu-item shell-menu-danger" onClick={handleLogout}>
            Log out
          </button>
        </div>
      )}
    </div>
  )
}
