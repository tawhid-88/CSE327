import { NavLink } from 'react-router-dom'
import { AdminOnly } from '../../accounts'
import { SHELL_APPS } from '../apps'
import ShellIcon from './ShellIcon'
import UserMenu from './UserMenu'
import { NotificationBell } from '../../notifications'

export default function ThinBar() {
  return (
    <aside className="shell-bar shell-bar-thin">
      <div className="shell-logo">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />
          <path d="M22 10v6" />
          <path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
        </svg>
      </div>

      <nav className="shell-thin-nav" aria-label="Portal apps">
        {SHELL_APPS.map((app) => (
          <NavLink
            key={app.path}
            to={app.path}
            end={app.path === '/'}
            title={app.name}
            aria-label={app.name}
            className={({ isActive }) => 'shell-thin-item' + (isActive ? ' shell-active' : '')}
          >
            <ShellIcon name={app.icon} />
          </NavLink>
        ))}
              <AdminOnly>
          <NavLink
            to="/manage-users"
            title="Manage users"
            aria-label="Manage users"
            className={({ isActive }) => 'shell-thin-item' + (isActive ? ' shell-active' : '')}
          >
            <ShellIcon name="shield" />
          </NavLink>
        </AdminOnly>
      </nav>

      <NotificationBell variant="thin" />
      <UserMenu />
    </aside>
  )
}