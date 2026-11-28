import { useEffect, useState } from 'react'
import { useAuth } from '../../accounts'
import { checkUsernameRequest, sendUsernameRequest } from '../../accounts/authApi'

export default function UsernameRequestBox() {
  const { user, refreshUser } = useAuth()
  const [open, setOpen] = useState(false)
  const [wantedUsername, setWantedUsername] = useState('')
  const [usernameCheck, setUsernameCheck] = useState(null)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  // live check while the student types (waits 0.4 seconds after the last key)
  useEffect(() => {
    if (wantedUsername.length < 3) {
      setUsernameCheck(null)
      return undefined
    }
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      const found = await checkUsernameRequest(wantedUsername, controller.signal)
      if (!controller.signal.aborted) setUsernameCheck(found)
    }, 400)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [wantedUsername])

  async function handleUsernameRequestSend() {
    setError('')
    setSending(true)
    try {
      await sendUsernameRequest(wantedUsername)
      await refreshUser()
      setOpen(false)
      setWantedUsername('')
      setUsernameCheck(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setSending(false)
    }
  }

  function handleUsernameRequestCancel() {
    setOpen(false)
    setWantedUsername('')
    setUsernameCheck(null)
    setError('')
  }

  if (user.pending_username) {
    return (
      <div className="auth-changepw">
        <p className="auth-note">
          Waiting for an admin to approve your new username: <strong>{user.pending_username}</strong>
        </p>
      </div>
    )
  }

  if (!open) {
    return (
      <div className="auth-changepw">
        <button type="button" className="auth-changepw-open" onClick={() => setOpen(true)}>
          Ask for a new username
        </button>
      </div>
    )
  }

  const canSend = usernameCheck?.available === true && !sending

  return (
    <div className="auth-changepw">
      <p className="auth-note">An admin must approve a new username. Your current username stays until then.</p>
      <input
        className="profile-username-input"
        type="text"
        value={wantedUsername}
        placeholder="new_username"
        maxLength={30}
        autoComplete="off"
        onChange={(e) => setWantedUsername(e.target.value.toLowerCase().trim())}
      />
      {usernameCheck && (
        <div className={usernameCheck.available ? 'profile-username-ok' : 'auth-error'}>{usernameCheck.message}</div>
      )}
      {error && <div className="auth-error">{error}</div>}
      <button type="button" className="auth-changepw-open" disabled={!canSend} onClick={handleUsernameRequestSend}>
        {sending ? 'Sending...' : 'Send request'}
      </button>
      <button type="button" className="auth-link-button" onClick={handleUsernameRequestCancel}>
        Cancel
      </button>
    </div>
  )
}