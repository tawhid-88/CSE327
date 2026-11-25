import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../AuthContext'

// A student with no ID yet can only see the waiting page.
// A required new password comes first (ForgotPasswordGuard handles that one).
export default function WaitForIdGuard({ children }) {
  const { user } = useAuth()
  const { pathname } = useLocation()

  if (user?.must_wait_for_id && !user.must_set_new_password && pathname !== '/waiting-for-id') {
    return <Navigate to="/waiting-for-id" replace />
  }
  return children
}