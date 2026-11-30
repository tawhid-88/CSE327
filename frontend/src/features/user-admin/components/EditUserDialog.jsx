import { useEffect, useState } from 'react'
import { updateUser } from '../userAdminApi'

export default function EditUserDialog({ person, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: person.name || '',
    student_id: person.student_id || '',
    username: person.username || '',
    email: person.email || '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    function handleEditUserKey(e) {
      if (e.key === 'Escape' && !saving) onClose()
    }
    document.addEventListener('keydown', handleEditUserKey)
    return () => document.removeEventListener('keydown', handleEditUserKey)
  }, [onClose, saving])

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const emailChanged = form.email.trim().toLowerCase() !== (person.email || '').toLowerCase()
  const idCleared = !person.is_admin && Boolean(person.student_id) && form.student_id.trim() === ''

  async function handleEditUserSubmit(e) {
    e.preventDefault()
    // send only what changed
    const changes = {}
    if (form.name.trim() !== (person.name || '')) changes.name = form.name
    if (form.student_id.trim() !== (person.student_id || '')) changes.student_id = form.student_id
    if (form.username.trim().toLowerCase() !== person.username) changes.username = form.username
    if (emailChanged) changes.email = form.email
    if (Object.keys(changes).length === 0) {
      onClose()
      return
    }
    setSaving(true)
    setError('')
    try {
      onSaved(await updateUser(person.id, changes))
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <div
      className="useradmin-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && !saving && onClose()}
    >
      <div className="useradmin-dialog" role="dialog" aria-modal="true" aria-labelledby="useradmin-dialog-title">
        <h2 className="useradmin-dialog-title" id="useradmin-dialog-title">Edit user</h2>

        <form onSubmit={handleEditUserSubmit}>
          <label className="useradmin-label" htmlFor="useradmin-name">Name</label>
          <input id="useradmin-name" className="useradmin-input" value={form.name} onChange={set('name')} maxLength={200} />

          <label className="useradmin-label" htmlFor="useradmin-id">Student / Employee ID</label>
          <input
            id="useradmin-id"
            className="useradmin-input"
            value={form.student_id}
            onChange={set('student_id')}
            maxLength={50}
            placeholder={person.is_admin ? 'Optional for admins' : 'Letters, numbers and hyphens'}
          />
          {idCleared && (
            <p className="useradmin-warn">Clearing the ID sends this student back to the waiting page.</p>
          )}

          <label className="useradmin-label" htmlFor="useradmin-username">Username</label>
          <input
            id="useradmin-username"
            className="useradmin-input"
            value={form.username}
            onChange={(e) => setForm((f) => ({ ...f, username: e.target.value.toLowerCase() }))}
            maxLength={30}
            autoCapitalize="none"
          />

          <label className="useradmin-label" htmlFor="useradmin-email">University email</label>
          <input id="useradmin-email" className="useradmin-input" type="email" value={form.email} onChange={set('email')} />
          {emailChanged && (
            <p className="useradmin-warn">
              After this change the student can only log in with Google using the new email.
            </p>
          )}

          {error && <p className="useradmin-error" role="alert">{error}</p>}

          <div className="useradmin-actions">
            <button type="button" className="useradmin-btn" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="useradmin-btn useradmin-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}