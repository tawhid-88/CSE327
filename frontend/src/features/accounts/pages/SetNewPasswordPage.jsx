import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../AuthContext'
import { setNewPassword } from '../authApi'
import AuthLayout from '../components/AuthLayout'
import PasswordField from '../components/PasswordField'

export default function SetNewPasswordPage() {
  const { user, checking, setUser, logout } = useAuth()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (checking) return null
  if (!user) return <Navigate to="/login" replace />
  // nothing to set (for example the password was already changed): go home
  if (!user.must_set_new_password) return <Navigate to="/" replace />

  async function handleSetNewPasswordSubmit(e) {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      // the answer has no "must set" flag, so once the user is set the page moves home by itself
      setUser(await setNewPassword(password, confirmPassword))
    } catch (err) {
      setError(err.message)
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <form onSubmit={handleSetNewPasswordSubmit}>
        <h2 className="auth-title">Set a new password</h2>
        <p className="auth-subtitle">Your email is verified. Choose a new password to continue.</p>

        <PasswordField
          id="set-new-password"
          label="New password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
        />
        <PasswordField
          id="set-new-password-confirm"
          label="Confirm new password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          autoComplete="new-password"
        />

        {error && <div className="auth-error">{error}</div>}

        <button className="auth-button" type="submit" disabled={submitting}>
          Save new password
        </button>

        <button type="button" className="auth-link-button" onClick={logout}>
          Log out
        </button>
      </form>
    </AuthLayout>
  )
}