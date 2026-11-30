import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AdminOnly, useAuth } from '../../accounts'
import ShellIcon from './ShellIcon'

export default function UserMenu() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)
  const shownName = user?.name || user?.username || ''
  const letter = (shownName[0] || '?').toUpperCase()

  useEffect(() => {
    if (!open) return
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

  return (
    <div className="shell-usermenu" ref={boxRef}>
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
      </button>

      {open && (
        <div className="shell-menu">
          <div className="shell-menu-name">
            {shownName}
            <AdminOnly>
              <span className="shell-admin-badge shell-admin-badge-inline"><ShellIcon name="shield" size={12} />Admin</span>
            </AdminOnly>
          </div>
          <Link to="/profile" className="shell-menu-item" onClick={() => setOpen(false)}>
            Profile
          </Link>
          <AdminOnly>
            <Link to="/manage-users" className="shell-menu-item" onClick={() => setOpen(false)}>
              Manage users
            </Link>
          </AdminOnly>
          <button type="button" className="shell-menu-item shell-menu-danger" onClick={logout}>
            Log out
          </button>
        </div>
      )}
    </div>
  )
}