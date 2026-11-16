import { useEffect, useState } from 'react'
import ConfirmDialog from './ConfirmDialog'
import { getMemories, getMemorySetting, setMemorySetting, deleteManyMemories } from '../api'

const newestFirst = (list) =>
  [...list].sort((a, b) => new Date(b.created) - new Date(a.created) || b.id - a.id)

export default function MemorySection() {
  const [status, setStatus] = useState('loading') // 'loading' | 'ready' | 'error'
  const [enabled, setEnabled] = useState(true)
  const [notes, setNotes] = useState([])
  const [picked, setPicked] = useState([])
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    Promise.all([getMemorySetting(), getMemories()])
      .then(([setting, list]) => {
        if (cancelled) return
        setEnabled(setting.enabled)
        setNotes(newestFirst(list))
        setStatus('ready')
      })
      .catch(() => {
        if (!cancelled) setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const allPicked = notes.length > 0 && picked.length === notes.length

  async function handleMemorySwitch() {
    const next = !enabled
    setEnabled(next)
    setError('')
    try {
      await setMemorySetting(next)
    } catch {
      setEnabled(!next)
      setError('Could not change the memory setting. Please try again.')
    }
  }

  function handleNotePick(id) {
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  function handleNotePickAll() {
    setPicked(allPicked ? [] : notes.map((n) => n.id))
  }

  async function handleMemoryDeleteConfirm() {
    setConfirming(false)
    setBusy(true)
    setError('')
    try {
      await deleteManyMemories(allPicked ? { all: true } : { ids: picked })
      setNotes((prev) => prev.filter((n) => !picked.includes(n.id)))
      setPicked([])
    } catch {
      setError('Could not delete the notes. Please try again.')
    }
    setBusy(false)
  }

  if (status === 'loading') return <p className="aig-notes-empty">Loading...</p>
  if (status === 'error') return <p className="aig-delete-error">Could not load your memory settings.</p>

  return (
    <>
      <div className="aig-settings-item">
        <div>
          <div className="aig-settings-label">Use memory</div>
          <div className="aig-settings-hint">
            When on, AI Guidance can save lasting facts about you and use them in its answers. When
            off, it neither reads nor saves notes. Your saved notes are kept either way.
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Use memory"
          className={'aig-switch' + (enabled ? ' aig-switch-on' : '')}
          onClick={handleMemorySwitch}
        >
          <span className="aig-switch-knob" />
        </button>
      </div>

      {error && <p className="aig-delete-error" role="alert">{error}</p>}

      <div className="aig-notes-head">
        <div className="aig-notes-title">Saved notes ({notes.length})</div>
        {notes.length > 0 && (
          <div className="aig-notes-tools">
            <label className="aig-selectall">
              <input type="checkbox" checked={allPicked} onChange={handleNotePickAll} />
              Select all
            </label>
            <button
              type="button"
              className="aig-settings-danger"
              disabled={picked.length === 0 || busy}
              onClick={() => setConfirming(true)}
            >
              {busy ? 'Deleting...' : `Delete selected (${picked.length})`}
            </button>
          </div>
        )}
      </div>

      {notes.length === 0 ? (
        <p className="aig-notes-empty">
          No saved notes yet. When you tell AI Guidance something lasting about yourself, it can save
          it here.
        </p>
      ) : (
        <ul className="aig-notes-list">
          {notes.map((n) => (
            <li key={n.id}>
              <label className="aig-note-row">
                <input type="checkbox" checked={picked.includes(n.id)} onChange={() => handleNotePick(n.id)} />
                <span>
                  {n.note}
                  <small>{new Date(n.created).toLocaleDateString()}</small>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}

      {confirming && (
        <ConfirmDialog
          title="Delete saved notes?"
          message={`AI Guidance will forget ${picked.length} saved note${picked.length === 1 ? '' : 's'}. This can't be undone.`}
          confirmLabel="Delete"
          onConfirm={handleMemoryDeleteConfirm}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  )
}