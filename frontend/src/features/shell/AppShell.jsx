import { Navigate } from 'react-router-dom'
import { useAuth } from '../accounts'
import './shell.css'
import FullBar from './components/FullBar'
import ThinBar from './components/ThinBar'

// The global frame.
// No `sidebar` given  -> full labeled bar.
// `sidebar` given     -> thin icon bar, then the page's own sidebar, then the page.
export default function AppShell({ sidebar, children }) {
  const { user, checking } = useAuth()

  if (checking) return null
  if (!user) return <Navigate to="/login" replace />

  return (
    <div className="shell-frame">
      {sidebar ? <ThinBar /> : <FullBar />}
      {sidebar}
      <main className="shell-main">{children}</main>
    </div>
  )
}