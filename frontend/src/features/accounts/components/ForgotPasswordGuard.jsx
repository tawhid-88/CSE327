import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../AuthContext'

// While a new password is still required, every page goes to /set-new-password.
export default function ForgotPasswordGuard({ children }) {
  const { user } = useAuth()
  const { pathname } = useLocation()

  if (user?.must_set_new_password && pathname !== '/set-new-password') {
    return <Navigate to="/set-new-password" replace />
  }
  return children
}