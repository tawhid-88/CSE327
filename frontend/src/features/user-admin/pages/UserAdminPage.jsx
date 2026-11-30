import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../accounts'
import { AppShell } from '../../shell'
import EditUserDialog from '../components/EditUserDialog'
import { answerUsernameRequest, listUsers } from '../userAdminApi'
import '../useradmin.css'

const PAGE_SIZE = 15

export default function UserAdminPage() {
  const { user, checking, isAdmin } = useAuth()
  const [searchText, setSearchText] = useState('')
  const [search, setSearch] = useState('')
  const [noId, setNoId] = useState(false)
  const [hasRequest, setHasRequest] = useState(false)
  const [page, setPage] = useState(1)
  const [state, setState] = useState({ status: 'loading', users: [], count: 0, error: '' })
  const [editing, setEditing] = useState(null)
  const [banner, setBanner] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  // wait until the admin stops typing, then search
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchText.trim())
      setPage(1)
    }, 350)
    return () => clearTimeout(timer)
  }, [searchText])

  useEffect(() => {
    if (!isAdmin) return
    const controller = new AbortController()
    setState((s) => ({ ...s, status: 'loading', error: '' }))
    listUsers({ search, noId, hasRequest, page }, controller.signal)
      .then((data) => setState({ status: 'ready', users: data.results, count: data.count, error: '' }))
      .catch((err) => {
        if (err?.name === 'AbortError') return
        if (/invalid page/i.test(err.message) && page > 1) {
          setPage(1) // the last page became empty after a change
          return
        }
        setState({ status: 'error', users: [], count: 0, error: err.message })
      })
    return () => controller.abort()
  }, [isAdmin, search, noId, hasRequest, page, reloadKey])

  if (checking) return null
  if (!user) return <Navigate to="/login" replace />
  if (!isAdmin) return <Navigate to="/" replace />

  const pages = Math.max(1, Math.ceil(state.count / PAGE_SIZE))

  function handleUserAdminFilter(e) {
    setNoId(e.target.checked)
    setPage(1)
  }

  function handleUserAdminRequestFilter(e) {
    setHasRequest(e.target.checked)
    setPage(1)
  }

  async function handleUserAdminRequestAnswer(person, action) {
    try {
      await answerUsernameRequest(person.id, action)
      const who = person.name || person.username
      setBanner(
        action === 'approve'
          ? `${who} now uses the username ${person.pending_username}.`
          : `Username request from ${who} was rejected.`,
      )
      setReloadKey((k) => k + 1)
    } catch (err) {
      setBanner(err.message)
    }
  }

  function handleUserAdminSaved(saved) {
    setEditing(null)
    setBanner(`Saved changes for ${saved.name || saved.username}.`)
    setReloadKey((k) => k + 1)
  }

  return (
    <AppShell>
      <div className="useradmin-page">
        <h1 className="useradmin-title">Manage users</h1>
        <p className="useradmin-lead">
          Find a student, add a missing ID, or fix a name, username or email. Only admins can open this page.
        </p>

        {banner && <p className="useradmin-banner" role="status">{banner}</p>}

        <div className="useradmin-tools">
          <input
            className="useradmin-search"
            type="search"
            placeholder="Search name, email, username or ID"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
          <label className="useradmin-check">
            <input type="checkbox" checked={noId} onChange={handleUserAdminFilter} />
            Only users waiting for an ID
          </label>
          <label className="useradmin-check">
            <input type="checkbox" checked={hasRequest} onChange={handleUserAdminRequestFilter} />
            Only users with a username request
          </label>
        </div>

        {state.status === 'error' && <p className="useradmin-error" role="alert">{state.error}</p>}
        {state.status === 'loading' && <p className="useradmin-muted" role="status">Loading...</p>}
        {state.status === 'ready' && state.users.length === 0 && <p className="useradmin-muted">No users found.</p>}

        {state.users.length > 0 && (
          <div className="useradmin-table-wrap">
            <table className="useradmin-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Username</th>
                  <th>ID</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {state.users.map((u) => (
                  <tr key={u.id}>
                    <td>{u.name || '(no name)'}</td>
                    <td>{u.email}</td>
                    <td>{u.username}</td>
                    <td>{u.student_id || '-'}</td>
                    <td>
                      {u.is_admin && <span className="useradmin-tag useradmin-tag-admin">Admin</span>}
                      {u.waiting_for_id && <span className="useradmin-tag useradmin-tag-wait">Waiting for ID</span>}
                      {u.pending_username && (
                        <span className="useradmin-tag useradmin-tag-wait">Wants: {u.pending_username}</span>
                      )}
                    </td>
                    <td>
                      <button type="button" className="useradmin-btn useradmin-btn-small" onClick={() => setEditing(u)}>
                        Edit
                      </button>
                      {u.pending_username && (
                        <>
                          <button
                            type="button"
                            className="useradmin-btn useradmin-btn-small"
                            onClick={() => handleUserAdminRequestAnswer(u, 'approve')}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="useradmin-btn useradmin-btn-small"
                            onClick={() => handleUserAdminRequestAnswer(u, 'reject')}
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="useradmin-pages">
          <button type="button" className="useradmin-btn useradmin-btn-small" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <span>Page {page} of {pages} ({state.count} users)</span>
          <button type="button" className="useradmin-btn useradmin-btn-small" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            Next
          </button>
        </div>

        {editing && (
          <EditUserDialog person={editing} onClose={() => setEditing(null)} onSaved={handleUserAdminSaved} />
        )}
      </div>
    </AppShell>
  )
}