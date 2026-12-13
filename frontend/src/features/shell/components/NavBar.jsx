import { Link, NavLink } from 'react-router-dom'
import { AdminOnly } from '../../accounts'
import { SHELL_APPS } from '../apps'
import ShellIcon from './ShellIcon'
import UserMenu from './UserMenu'
import { NotificationBell } from '../../notifications'

/**
 * The one navigation panel used by every page.
 *
 * - Expanded: full labels (260px). Collapsed: a compact rail that still shows
 *   the icon AND the name, so nothing is a mystery icon (84px).
 * - At 900px and below it becomes an off-canvas drawer opened from the top
 *   bar; `onNavigate` closes it after a link is followed.
 */
export default function NavBar({ collapsed = false, onToggle, onNavigate }) {
  const itemClass = ({ isActive }) =>
    'shell-nav-item' + (isActive ? ' shell-active' : '')

  return (
    <aside
      className={'shell-bar' + (collapsed ? ' shell-bar-collapsed' : '')}
      id="shell-nav"
      aria-label="Main navigation"
    >
      <div className="shell-brand">
        <Link to="/" className="shell-logo" aria-label="CampusConnect home" onClick={onNavigate}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />
            <path d="M22 10v6" />
            <path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
          </svg>
        </Link>
        <div className="shell-brand-text">
          <div className="shell-brand-name">CampusConnect</div>
          <div className="shell-brand-sub">AI PORTAL</div>
        </div>
      </div>

      <button
        type="button"
        className="shell-collapse"
        onClick={onToggle}
        aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
        title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
        aria-expanded={!collapsed}
      >
        <ShellIcon name={collapsed ? 'expand' : 'collapse'} size={18} />
        <span className="shell-nav-label">{collapsed ? 'Expand' : 'Collapse'}</span>
      </button>

      <nav className="shell-nav" aria-label="Portal apps">
        {SHELL_APPS.map((app) => (
          <NavLink
            key={app.path}
            to={app.path}
            end={app.path === '/'}
            title={app.name}
            className={itemClass}
            onClick={onNavigate}
          >
            <ShellIcon name={app.icon} />
            <span className="shell-nav-label">{app.name}</span>
          </NavLink>
        ))}
        <AdminOnly>
          <NavLink
            to="/manage-users"
            title="Manage users"
            className={itemClass}
            onClick={onNavigate}
          >
            <ShellIcon name="shield" />
            <span className="shell-nav-label">Manage users</span>
          </NavLink>
        </AdminOnly>
      </nav>

      <div className="shell-bar-foot">
        <NotificationBell variant={collapsed ? 'thin' : 'full'} />
        <UserMenu showName={!collapsed} onNavigate={onNavigate} />
      </div>
    </aside>
  )
}
