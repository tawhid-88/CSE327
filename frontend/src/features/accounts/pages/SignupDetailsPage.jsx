import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../AuthContext'
import { signupComplete, signupState } from '../authApi'
import AuthLayout from '../components/AuthLayout'
import PasswordField from '../components/PasswordField'

export default function SignupDetailsPage() {
  const { user, checking, setUser } = useAuth()
  const [signup, setSignup] = useState(undefined) // undefined = loading, null = no signup in progress
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [studentId, setStudentId] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pictureFailed, setPictureFailed] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    signupState().then((found) => {
      setSignup(found)
      if (found) setName(found.name)
    })
  }, [])

  if (checking || signup === undefined) return null
  if (user) return <Navigate to="/" replace />
  if (signup === null) return <Navigate to="/signup" replace />

  async function handleSignupDetailsSubmit(e) {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      // the account is created and logged in; once the user is set, the page moves on by itself
      setUser(
        await signupComplete({
          name,
          username,
          student_id: studentId,
          password,
          confirm_password: confirmPassword,
        }),
      )
    } catch (err) {
      setError(err.message)
      setSubmitting(false)
    }
  }

  const letter = (name || signup.email)[0].toUpperCase()

  return (
    <AuthLayout
      headline="Your campus, all in one place."
      text="Verify your NSU email once, set up your profile in a minute, and you are in."
    >
      <form onSubmit={handleSignupDetailsSubmit}>
        <h2 className="auth-title">Set up your account</h2>
        <p className="auth-note">
          We couldn't find an account for this email, so let's set one up.
        </p>

        <div className="auth-profile-row">
          {signup.picture && !pictureFailed ? (
            <img
              className="auth-avatar"
              src={signup.picture}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setPictureFailed(true)}
            />
          ) : (
            <div className="auth-avatar">{letter}</div>
          )}
          <div className="auth-profile-email">{signup.email}</div>
        </div>

        <label className="auth-label" htmlFor="signup-details-name">Name</label>
        <input
          id="signup-details-name"
          className="auth-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          autoFocus
        />

        <label className="auth-label" htmlFor="signup-details-username">Username</label>
        <input
          id="signup-details-username"
          className="auth-input"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
        />

        <label className="auth-label" htmlFor="signup-details-studentid">Student / Employee ID</label>
        <input
          id="signup-details-studentid"
          className="auth-input"
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
          placeholder="e.g. 2413054042"
        />

        <PasswordField
          id="signup-details-password"
          label="Password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
        />
        <PasswordField
          id="signup-details-confirm-password"
          label="Confirm password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          autoComplete="new-password"
        />

        {error && <div className="auth-error">{error}</div>}

        <button className="auth-button" type="submit" disabled={submitting}>
          Create account
        </button>

        <p className="auth-switch">
          <Link to="/signup">Start over</Link>
        </p>
      </form>
    </AuthLayout>
  )
}