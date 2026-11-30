import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../AuthContext'
import AuthLayout from '../components/AuthLayout'

export default function WaitForIdPage() {
  const { user, checking, refreshUser, logout } = useAuth()
  const [checkingAgain, setCheckingAgain] = useState(false)
  const [stillWaiting, setStillWaiting] = useState(false)

  if (checking) return null
  if (!user) return <Navigate to="/login" replace />
  // the ID was added (or this user never needed one): go home
  if (!user.must_wait_for_id) return <Navigate to="/" replace />

  async function handleWaitForIdCheck() {
    setCheckingAgain(true)
    setStillWaiting(false)
    await refreshUser() // if the ID is there now, this page moves home by itself
    setStillWaiting(true)
    setCheckingAgain(false)
  }

  return (
    <AuthLayout
      headline="Almost there."
      text="Your account is ready. One more thing is needed before you can use CampusConnect."
    >
      <h2 className="auth-title">Waiting for your ID</h2>
      <p className="auth-note">
        We could not get your student or employee ID from your university email. An admin will add
        it. When it is added, the admin will tell you, and you can log in with your username and
        password to use CampusConnect.
      </p>

      <div className="auth-wait-info">
        <div><span>Name: </span>{user.name}</div>
        <div><span>Email: </span>{user.email}</div>
        <div><span>Username: </span>{user.username}</div>
      </div>

      {stillWaiting && <p className="auth-note">Your ID has not been added yet.</p>}

      <button className="auth-button" type="button" onClick={handleWaitForIdCheck} disabled={checkingAgain}>
        {checkingAgain ? 'Checking...' : 'Check again'}
      </button>

      <button type="button" className="auth-link-button" onClick={logout}>
        Log out
      </button>
    </AuthLayout>
  )
}