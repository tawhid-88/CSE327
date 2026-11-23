import { useEffect, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../AuthContext'
import { checkUsername, signupComplete, signupState } from '../authApi'
import AuthLayout from '../components/AuthLayout'
import PasswordField from '../components/PasswordField'

// A grey read-only box with a lock icon on the right
function LockedField({ id, value, placeholder }) {
  return (
    <div className="auth-locked-wrap">
      <input
        id={id}
        className="auth-input auth-input-locked"
        value={value}
        placeholder={placeholder}
        readOnly
        tabIndex={-1}
      />
      <span className="auth-lock" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
      </span>
    </div>
  )
}

export default function SignupDetailsPage() {
  const { user, checking, setUser } = useAuth()
  const [signup, setSignup] = useState(undefined) // undefined = loading, null = no signup in progress
  const [typedName, setTypedName] = useState('') // used only when Google gave no name
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pictureFailed, setPictureFailed] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [usernameStatus, setUsernameStatus] = useState('idle') // idle | checking | available | taken | format | error
  const [capsHint, setCapsHint] = useState(0) // 0 = hidden; a new number restarts the fade
  const capsTimer = useRef(null)

  useEffect(() => () => clearTimeout(capsTimer.current), [])

  useEffect(() => {
    signupState().then(setSignup)
  }, [])

  // live username check: wait until the student stops typing, then ask the server
  useEffect(() => {
    const value = username.trim()
    if (!value) {
      setUsernameStatus('idle')
      return
    }
    // quick format check so we do not ask the server about nonsense (the server stays the judge)
    if (!/^[A-Za-z0-9_.]{3,30}$/.test(value)) {
      setUsernameStatus('format')
      return
    }
    setUsernameStatus('checking')
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      const answer = await checkUsername(value, controller.signal)
      if (controller.signal.aborted) return
      if (!answer) setUsernameStatus('error')
      else if (answer.available) setUsernameStatus('available')
      else setUsernameStatus(answer.reason === 'format' ? 'format' : 'taken')
    }, 450)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [username])

  if (checking || signup === undefined) return null
  if (user) return <Navigate to="/" replace />
  if (signup === null) return <Navigate to="/signup" replace />

  const nameLocked = Boolean(signup.name)
  const shownName = nameLocked ? signup.name : typedName
  const idFound = Boolean(signup.student_id)

  const usernameMessage = {
    checking: ['Checking...', 'wait'],
    available: ['This username is available', 'ok'],
    taken: ['This username is already taken', 'bad'],
    format: ['Use 3 to 30 letters, numbers, dots or underscores', 'bad'],
    error: ['Could not check right now. You can still try to create the account.', 'wait'],
  }[usernameStatus]

  // the username is always lowercase; typing a capital letter shows a short hint
  function handleUsernameChange(e) {
    const typed = e.target.value
    const lower = typed.toLowerCase()
    setUsername(lower)
    if (typed !== lower) {
      setCapsHint((n) => n + 1)
      clearTimeout(capsTimer.current)
      capsTimer.current = setTimeout(() => setCapsHint(0), 3000)
    }
  }

  async function handleSignupDetailsSubmit(e) {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      // the name (only when Google gave none) and the ID are decided by the server, not here
      setUser(
        await signupComplete({
          name: shownName,
          username,
          password,
          confirm_password: confirmPassword,
        }),
      )
    } catch (err) {
      setError(err.message)
      setSubmitting(false)
    }
  }

  const letter = (shownName || signup.email)[0].toUpperCase()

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
        {nameLocked ? (
          <>
            <LockedField id="signup-details-name" value={signup.name} />
            <p className="auth-hint">From your university email. Only an admin can change it.</p>
          </>
        ) : (
          <input
            id="signup-details-name"
            className="auth-input"
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
            autoComplete="name"
            autoFocus
          />
        )}

        <label className="auth-label" htmlFor="signup-details-username">Username</label>
        <input
          id="signup-details-username"
          className="auth-input"
          value={username}
          onChange={handleUsernameChange}
          autoComplete="username"
          autoFocus={nameLocked}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
        {capsHint > 0 && (
          <p key={capsHint} className="auth-live auth-live-hint" role="status">
            Usernames can only use lowercase letters.
          </p>
        )}
        {capsHint === 0 && usernameMessage && (
          <p className={'auth-live auth-live-' + usernameMessage[1]} role="status">
            {usernameMessage[0]}
          </p>
        )}

        <label className="auth-label" htmlFor="signup-details-studentid">Student / Employee ID</label>
        <LockedField id="signup-details-studentid" value={signup.student_id || ''} placeholder="Not found" />
        <p className="auth-hint">
          {idFound
            ? 'From your university email. Only an admin can change it.'
            : 'We could not get your ID from your email. An admin will add it after you create your account.'}
        </p>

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

        <button
          className="auth-button"
          type="submit"
          disabled={submitting || usernameStatus === 'taken' || usernameStatus === 'format'}
        >
          Create account
        </button>

        <p className="auth-switch">
          <Link to="/signup">Start over</Link>
        </p>
      </form>
    </AuthLayout>
  )
}