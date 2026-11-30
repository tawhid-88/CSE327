import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../AuthContext'
import { googleAuth, signupGoogleConfig } from '../authApi'
import AuthLayout from '../components/AuthLayout'
import GoogleSignInButton from '../components/GoogleSignInButton'

export default function SignupPage() {
  const { user, checking, setUser } = useAuth()
  const navigate = useNavigate()
  const [googleConfig, setGoogleConfig] = useState(undefined) // undefined = loading, null = not available
  const [error, setError] = useState('')

  useEffect(() => {
    signupGoogleConfig().then(setGoogleConfig)
  }, [])

  if (checking) return null
  if (user) return <Navigate to="/" replace />

  async function handleSignupGoogle(credential) {
    setError('')
    try {
      const data = await googleAuth(credential)
      if (data.status === 'logged_in') {
        setUser(data.user) // this email already has an account: log in directly
      } else {
        navigate('/signup/details')
      }
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <AuthLayout
      headline="Your campus, all in one place."
      text="Verify your NSU email once, set up your profile in a minute, and you are in."
    >
      <h2 className="auth-title">Create your account</h2>
      <p className="auth-subtitle">
        Verify your NSU email with the Google account that ends in @northsouth.edu.
      </p>

      {googleConfig === undefined ? null : googleConfig?.client_id ? (
        <GoogleSignInButton
          clientId={googleConfig.client_id}
          onCredential={handleSignupGoogle}
          onError={setError}
          text="signup_with"
        />
      ) : (
        <div className="auth-error">Google signup is turned off right now.</div>
      )}

      {error && <div className="auth-error">{error}</div>}

      <p className="auth-switch">
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </AuthLayout>
  )
}