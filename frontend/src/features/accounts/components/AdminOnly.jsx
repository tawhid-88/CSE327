import { useAuth } from '../AuthContext'

// Shows its content only to admins. This only hides things on screen:
// the backend must also use IsAdminRole, because that is the real lock.
export default function AdminOnly({ children, fallback = null }) {
  const { isAdmin } = useAuth()
  return isAdmin ? children : fallback
}