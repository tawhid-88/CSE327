import { Link, NavLink } from 'react-router-dom'
import { AdminOnly, useAuth } from '../../accounts'
import { SHELL_APPS } from '../apps'
import ShellIcon from './ShellIcon'
import { NotificationBell } from '../../notifications'

export default function FullBar() {
  const { user, logout } = useAuth()
  const shownName = user?.name || user?.username || ''
  const letter = (shownName[0] || '?').toUpperCase()

  return (
    <aside className="shell-bar shell-bar-full">
      <div className="shell-brand">
        <div className="shell-logo">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />
            <path d="M22 10v6" />
            <path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
          </svg>
        </div>
        <div>
          <div className="shell-brand-name">CampusConnect</div>
          <div className="shell-brand-sub">AI PORTAL</div>
        </div>
      </div>

      <nav className="shell-nav" aria-label="Portal apps">
        {SHELL_APPS.map((app) => (
          <NavLink
            key={app.path}
            to={app.path}
            end={app.path === '/'}
            className={({ isActive }) => 'shell-nav-item' + (isActive ? ' shell-active' : '')}
          >
            <ShellIcon name={app.icon} />
            <span>{app.name}</span>
          </NavLink>
        ))}
              <AdminOnly>
          <NavLink
            to="/manage-users"
            className={({ isActive }) => 'shell-nav-item' + (isActive ? ' shell-active' : '')}
          >
            <ShellIcon name="shield" />
            <span>Manage users</span>
          </NavLink>
        </AdminOnly>
      </nav>

      <NotificationBell variant="full" />

      <div className="shell-user-card">
        <Link to="/profile" className="shell-user-link" title="Your profile">
          {user?.picture ? (
            <img className="shell-avatar" src={user.picture} alt="" referrerPolicy="no-referrer" />
          ) : (
            <div className="shell-avatar">{letter}</div>
          )}
          <div className="shell-user-info">
            <div className="shell-user-name">{shownName}</div>
            <AdminOnly>
              <span className="shell-admin-badge"><ShellIcon name="shield" size={12} />Admin</span>
            </AdminOnly>
          </div>
        </Link>
        <button type="button" className="shell-logout" onClick={logout} title="Log out" aria-label="Log out">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </button>
      </div>
    </aside>
  )
}