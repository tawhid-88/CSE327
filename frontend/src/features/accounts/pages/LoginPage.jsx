import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../AuthContext'
import { googleAuth, signupGoogleConfig } from '../authApi'
import AuthLayout from '../components/AuthLayout'
import GoogleSignInButton from '../components/GoogleSignInButton'

function EyeIcon({ off }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {off ? (
        <>
          <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
          <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
          <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
          <line x1="2" x2="22" y1="2" y2="22" />
        </>
      ) : (
        <>
          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  )
}

export default function LoginPage() {
  const { user, checking, login, setUser } = useAuth()
  const navigate = useNavigate()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [googleConfig, setGoogleConfig] = useState(undefined) // undefined = loading, null = not available
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    signupGoogleConfig().then(setGoogleConfig)
  }, [])

  if (checking) return null
  // already logged in: no need to see the login page
  if (user) return <Navigate to="/" replace />

  async function handleLoginSubmit(e) {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await login(identifier, password)
    } catch (err) {
      setError(err.message)
    }
    setSubmitting(false)
  }

  async function handleLoginGoogle(credential) {
    setError('')
    try {
      const data = await googleAuth(credential)
      if (data.status === 'logged_in') {
        setUser(data.user) // the page moves on by itself once the user is set
      } else {
        navigate('/signup/details') // no account yet: set one up
      }
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <AuthLayout>
      <form onSubmit={handleLoginSubmit}>
        <h2 className="auth-title">Welcome back</h2>
        <p className="auth-subtitle">Log in to continue to CampusConnect.</p>

        <label className="auth-label" htmlFor="login-identifier">Username or Email</label>
        <input
          id="login-identifier"
          className="auth-input"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          autoComplete="username"
          autoFocus
        />

        <label className="auth-label" htmlFor="login-password">Password</label>
        <div className="auth-password-wrap">
          <input
            id="login-password"
            className="auth-input"
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
          <button
            type="button"
            className="auth-eye"
            onClick={() => setShowPassword((s) => !s)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
          >
            <EyeIcon off={showPassword} />
          </button>
        </div>

        

        {error && <div className="auth-error">{error}</div>}

        <button className="auth-button" type="submit" disabled={submitting}>
          Log in
        </button>

        <Link to="/forgot-password" className="auth-forgot">Forgotten password?</Link>


        {googleConfig?.client_id ? (
          <>
            <div className="auth-divider">or</div>
            <GoogleSignInButton
              clientId={googleConfig.client_id}
              onCredential={handleLoginGoogle}
              onError={setError}
            />
          </>
        ) : googleConfig === null ? (
          <div className="auth-error" role="status">
            Google sign-in is unavailable. Check the backend connection and Google client configuration.
          </div>
        ) : null}

        <p className="auth-switch">
          New here? <Link to="/signup">Create an account</Link>
        </p>
      </form>
    </AuthLayout>
  )
}