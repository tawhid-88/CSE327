import { useEffect, useRef, useState } from 'react'
import ConfirmDialog from './ConfirmDialog'

const svgProps = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
}

export default function FolderItem({ folder, shownCount, totalChats, open, onToggle, onRename, onDelete }) {
  const [menu, setMenu] = useState(null)
  const [renaming, setRenaming] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [deleteChats, setDeleteChats] = useState(false)
  const [draft, setDraft] = useState('')
  const menuRef = useRef(null)
  const buttonRef = useRef(null)
  const renameRef = useRef(null)
  const cancelled = useRef(false)

  useEffect(() => {
    if (!menu) return
    function close(e) {
      if (menuRef.current?.contains(e.target)) return
      if (buttonRef.current?.contains(e.target)) return
      setMenu(null)
    }
    function closeAlways() {
      setMenu(null)
    }
    document.addEventListener('mousedown', close)
    window.addEventListener('resize', closeAlways)
    window.addEventListener('scroll', closeAlways, true)
    return () => {
      document.removeEventListener('mousedown', close)
      window.removeEventListener('resize', closeAlways)
      window.removeEventListener('scroll', closeAlways, true)
    }
  }, [menu])

  useEffect(() => {
    if (renaming && renameRef.current) {
      renameRef.current.focus()
      renameRef.current.select()
    }
  }, [renaming])

  function openFolderMenu(e) {
    e.stopPropagation()
    if (menu) {
      setMenu(null)
      return
    }
    const rect = e.currentTarget.getBoundingClientRect()
    const width = 170
    const height = 96
    const top = rect.bottom + height > window.innerHeight ? rect.top - height - 4 : rect.bottom + 4
    setMenu({ top, left: Math.max(8, rect.right - width) })
  }

  function handleFolderRenameStart() {
    setMenu(null)
    cancelled.current = false
    setDraft(folder.name)
    setRenaming(true)
  }

  function finishFolderRename() {
    setRenaming(false)
    const name = draft.trim()
    if (!cancelled.current && name && name !== folder.name) onRename(folder.id, name)
  }

  function handleFolderRenameKey(e) {
    if (e.key === 'Enter') {
      e.preventDefault()
      e.target.blur()
    } else if (e.key === 'Escape') {
      cancelled.current = true
      e.target.blur()
    }
  }

  function handleFolderDeleteStart() {
    setMenu(null)
    setDeleteChats(false)
    setConfirming(true)
  }

  function handleFolderDeleteConfirm() {
    setConfirming(false)
    onDelete(folder.id, deleteChats)
  }

  return (
    <div
      className="aig-folder-row"
      role="button"
      aria-expanded={open}
      onClick={() => !renaming && onToggle(folder.id)}
    >
      <svg {...svgProps} className={'aig-chevron' + (open ? ' aig-chevron-open' : '')}>
        <polyline points="9 18 15 12 9 6" />
      </svg>
      <svg {...svgProps}>
        <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
      </svg>

      {renaming ? (
        <input
          ref={renameRef}
          className="aig-rename-input"
          value={draft}
          maxLength={100}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleFolderRenameKey}
          onBlur={finishFolderRename}
          onClick={(e) => e.stopPropagation()}
        />
      ) : (
        <span className="aig-folder-name">{folder.name}</span>
      )}

      {!renaming && <span className="aig-archived-count">{shownCount}</span>}

      {!renaming && (
        <button
          ref={buttonRef}
          type="button"
          className={'aig-dots' + (menu ? ' aig-dots-open' : '')}
          onClick={openFolderMenu}
          aria-label="Folder options"
        >
          <svg {...svgProps} fill="currentColor" stroke="none">
            <circle cx="12" cy="5" r="1.7" />
            <circle cx="12" cy="12" r="1.7" />
            <circle cx="12" cy="19" r="1.7" />
          </svg>
        </button>
      )}

      {menu && (
        <div
          ref={menuRef}
          className="aig-menu"
          style={{ top: menu.top, left: menu.left }}
          onClick={(e) => e.stopPropagation()}
        >
          <button type="button" className="aig-menu-item" onClick={handleFolderRenameStart}>
            <svg {...svgProps}>
              <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
            </svg>
            Rename
          </button>
          <button type="button" className="aig-menu-item aig-menu-danger" onClick={handleFolderDeleteStart}>
            <svg {...svgProps}>
              <path d="M3 6h18" />
              <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
              <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
            </svg>
            Delete
          </button>
        </div>
      )}

      {confirming && (
        <ConfirmDialog
          title="Delete folder?"
          message={
            deleteChats
              ? `The folder "${folder.name}" and all the chats inside it will be permanently deleted.`
              : `The folder "${folder.name}" will be removed.${totalChats > 0 ? ' Its chats are kept and move back to your main list.' : ''}`
          }
          confirmLabel="Delete"
          onConfirm={handleFolderDeleteConfirm}
          onCancel={() => setConfirming(false)}
        >
          {totalChats > 0 && (
            <label className="aig-confirm-check">
              <input
                type="checkbox"
                checked={deleteChats}
                onChange={(e) => setDeleteChats(e.target.checked)}
              />
              <span>
                Also delete the {totalChats} chat{totalChats === 1 ? '' : 's'} inside (including
                pinned and archived ones). This can't be undone.
              </span>
            </label>
          )}
        </ConfirmDialog>
      )}
    </div>
  )
}