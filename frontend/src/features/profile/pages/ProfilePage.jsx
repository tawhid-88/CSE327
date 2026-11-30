import { ChangePasswordBox, useAuth } from '../../accounts'
import { AppShell } from '../../shell'
import ProfilePictureBox from '../components/ProfilePictureBox'
import UsernameRequestBox from '../components/UsernameRequestBox'
import '../profile.css'

function LockIcon() {
  return (
    <svg
      className="profile-lock"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label="Locked"
    >
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  )
}

function LockedRow({ label, value, hint }) {
  return (
    <div className="profile-row">
      <div className="profile-label">{label}</div>
      <div className="profile-value">
        <span className="profile-value-text">{value}</span>
        <LockIcon />
      </div>
      {hint && <div className="profile-hint">{hint}</div>}
    </div>
  )
}

export default function ProfilePage() {
  const { user, logout, isAdmin } = useAuth()
  if (!user) return <AppShell>{null}</AppShell>

  const shownName = user.name || user.username
  const letter = (shownName[0] || '?').toUpperCase()
  const fromEmail = 'From your university email. Only an admin can change it.'

  return (
    <AppShell>
      <div className="profile-page">
        <div className="profile-card">
          <div className="profile-head">
            {user.picture ? (
              <img className="profile-avatar" src={user.picture} alt="" referrerPolicy="no-referrer" />
            ) : (
              <div className="profile-avatar">{letter}</div>
            )}
            <div className="profile-head-text">
              <h1 className="profile-title">{shownName}</h1>
              {isAdmin && <span className="profile-admin-badge">Admin</span>}
            </div>
          </div>

          <ProfilePictureBox />

          <LockedRow label="Name" value={shownName} hint={fromEmail} />
          <LockedRow label="University email" value={user.email} hint={fromEmail} />
          {user.student_id && <LockedRow label="Student / Employee ID" value={user.student_id} hint={fromEmail} />}
          <LockedRow label="Username" value={user.username} hint="You use it to log in with your password." />

          <UsernameRequestBox />

          <ChangePasswordBox />

          <button type="button" className="profile-logout" onClick={logout}>
            Log out
          </button>
        </div>
      </div>
    </AppShell>
  )
}