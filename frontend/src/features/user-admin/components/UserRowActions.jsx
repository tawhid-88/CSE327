import { useState } from 'react'

// Turn off / Turn on and Delete (with a warning) for one user row.
// Nothing is shown for admins and for your own row; the server refuses those too.
export default function UserRowActions({ person, currentUser, onSetActive, onDelete }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  const isSelf =
    Boolean(currentUser) &&
    (currentUser.id === person.id ||
      (Boolean(currentUser.username) && currentUser.username === person.username))
  if (person.is_admin || isSelf) return null

  const turnedOff = person.is_active === false

  async function handleToggle() {
    setBusy(true)
    try {
      await onSetActive(person, turnedOff)
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    setBusy(true)
    try {
      await onDelete(person)
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }

  if (confirming) {
    return (
      <span className="useradmin-confirm" role="alert">
        <span className="useradmin-confirm-text">Delete this account? This cannot be undone.</span>
        <button
          type="button"
          className="useradmin-btn useradmin-btn-small useradmin-btn-danger useradmin-btn-danger-solid"
          disabled={busy}
          onClick={handleDelete}
        >
          Yes, delete
        </button>
        <button
          type="button"
          className="useradmin-btn useradmin-btn-small"
          disabled={busy}
          onClick={() => setConfirming(false)}
        >
          Keep
        </button>
      </span>
    )
  }

  return (
    <>
      <button type="button" className="useradmin-btn useradmin-btn-small" disabled={busy} onClick={handleToggle}>
        {turnedOff ? 'Turn on' : 'Turn off'}
      </button>
      <button
        type="button"
        className="useradmin-btn useradmin-btn-small useradmin-btn-danger"
        disabled={busy}
        onClick={() => setConfirming(true)}
      >
        Delete
      </button>
    </>
  )
}
