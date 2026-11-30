import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import ConfirmDialog from './ConfirmDialog'

const KEYS = ['pinned', 'archived', 'folders', 'regular']

function CheckRow({ label, hint, checked, disabled, onChange }) {
  return (
    <label className={'aig-delete-row' + (disabled ? ' aig-delete-row-off' : '')}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={onChange} />
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  )
}

export default function DeleteChatsDialog({ chats, folders, onDelete, onDone, onClose }) {
  const [checked, setChecked] = useState({ pinned: false, archived: false, folders: false, regular: false })
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const isRegular = (c) => !c.pinned && !c.archived && !c.folder
  const counts = {
    pinned: chats.filter((c) => c.pinned).length,
    archived: chats.filter((c) => c.archived).length,
    folders: folders.length,
    regular: chats.filter(isRegular).length,
  }
  const chatsInFolders = chats.filter((c) => c.folder).length

  const enabled = KEYS.filter((k) => counts[k] > 0)
  const allChecked = enabled.length > 0 && enabled.every((k) => checked[k])
  const anyChecked = enabled.some((k) => checked[k])

  // chats that match ANY ticked box
  const willDelete = chats.filter(
    (c) =>
      (checked.pinned && c.pinned) ||
      (checked.archived && c.archived) ||
      (checked.folders && c.folder) ||
      (checked.regular && isRegular(c)),
  ).length
  const willDeleteFolders = checked.folders ? folders.length : 0

  useEffect(() => {
    function handleDeleteChatsKey(e) {
      if (e.key !== 'Escape' || busy) return
      // a second popup (the "Are you sure?" one) is open: it closes itself first
      if (document.querySelectorAll('.aig-modal-overlay').length > 1) return
      onClose()
    }
    document.addEventListener('keydown', handleDeleteChatsKey)
    return () => document.removeEventListener('keydown', handleDeleteChatsKey)
  }, [busy, onClose])

  function handleDeleteAllToggle() {
    const next = {}
    KEYS.forEach((k) => {
      next[k] = !allChecked && counts[k] > 0
    })
    setChecked(next)
  }

  function handleDeleteOneToggle(key) {
    setChecked((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  async function handleDeleteChatsConfirm() {
    setConfirming(false)
    setBusy(true)
    setError('')
    try {
      const options = {}
      KEYS.forEach((k) => {
        options[k] = checked[k] && counts[k] > 0
      })
      const result = await onDelete(options)
      onDone(result)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const parts = []
  if (willDelete > 0) parts.push(`${willDelete} chat${willDelete === 1 ? '' : 's'}`)
  if (willDeleteFolders > 0) parts.push(`${willDeleteFolders} folder${willDeleteFolders === 1 ? '' : 's'}`)

  return createPortal(
    <div
      className="aig-modal-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div className="aig-modal aig-modal-left" role="dialog" aria-modal="true" aria-labelledby="aig-delete-title">
        <h3 className="aig-modal-title" id="aig-delete-title">Delete chats</h3>
        <p className="aig-modal-text">Delete all chats including:</p>

        <div className="aig-delete-list">
          <CheckRow
            label="All"
            checked={allChecked}
            disabled={enabled.length === 0}
            onChange={handleDeleteAllToggle}
          />
          <div className="aig-delete-sep" />
          <CheckRow
            label={`Pinned chats (${counts.pinned})`}
            checked={checked.pinned}
            disabled={counts.pinned === 0}
            onChange={() => handleDeleteOneToggle('pinned')}
          />
          <CheckRow
            label={`Archived chats (${counts.archived})`}
            checked={checked.archived}
            disabled={counts.archived === 0}
            onChange={() => handleDeleteOneToggle('archived')}
          />
          <CheckRow
            label={`Folders (${counts.folders})`}
            hint={`Also deletes the chats inside them (${chatsInFolders})`}
            checked={checked.folders}
            disabled={counts.folders === 0}
            onChange={() => handleDeleteOneToggle('folders')}
          />
          <CheckRow
            label={`Regular chats (${counts.regular})`}
            hint="Not pinned, not archived, not in a folder"
            checked={checked.regular}
            disabled={counts.regular === 0}
            onChange={() => handleDeleteOneToggle('regular')}
          />
        </div>

        {error && <p className="aig-delete-error" role="alert">{error}</p>}

        <div className="aig-modal-actions">
          <button type="button" className="aig-modal-cancel" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="aig-modal-confirm"
            disabled={!anyChecked || busy}
            onClick={() => setConfirming(true)}
          >
            {busy ? 'Deleting...' : 'Delete'}
          </button>
        </div>
      </div>

      {confirming && (
        <ConfirmDialog
          title="Are you sure?"
          message={`This will permanently delete ${parts.join(' and ')}, with all their messages and files. This can't be undone.`}
          confirmLabel="Delete"
          onConfirm={handleDeleteChatsConfirm}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>,
    document.body,
  )
}