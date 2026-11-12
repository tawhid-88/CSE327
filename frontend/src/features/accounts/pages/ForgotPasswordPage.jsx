import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../AuthContext'
import { googleAuth, signupGoogleConfig } from '../authApi'
import AuthLayout from '../components/AuthLayout'
import GoogleSignInButton from '../components/GoogleSignInButton'

export default function ForgotPasswordPage() {
  const { user, checking, setUser } = useAuth()
  const [googleConfig, setGoogleConfig] = useState(undefined) // undefined = loading, null = not available
  const [noAccount, setNoAccount] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    signupGoogleConfig().then(setGoogleConfig)
  }, [])

  if (checking) return null
  // after a good Google check the user is set, and this line sends them to choose a new password
  if (user) return <Navigate to={user.must_set_new_password ? '/set-new-password' : '/'} replace />

  async function handleForgotGoogle(credential) {
    setError('')
    setNoAccount(false)
    try {
      const data = await googleAuth(credential, 'forgot')
      if (data.status === 'no_account') setNoAccount(true)
      else setUser(data.user)
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <AuthLayout>
      <h2 className="auth-title">Forgot your password?</h2>
      <p className="auth-subtitle">
        Verify your NSU email with Google, then choose a new password.
      </p>

      {googleConfig === undefined ? null : googleConfig?.client_id ? (
        <GoogleSignInButton
          clientId={googleConfig.client_id}
          onCredential={handleForgotGoogle}
          onError={setError}
        />
      ) : (
        <div className="auth-error">Google sign-in is turned off right now.</div>
      )}

      {noAccount && (
        <div className="auth-error">
          We couldn't find an account for this email. <Link to="/signup">Create an account</Link>
        </div>
      )}
      {error && <div className="auth-error">{error}</div>}

      <p className="auth-switch">
        <Link to="/login">Back to log in</Link>
      </p>
    </AuthLayout>
  )
}