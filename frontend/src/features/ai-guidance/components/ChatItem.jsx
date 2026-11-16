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

const FOLDER_PATH =
  'M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z'

function PinIcon() {
  return (
    <svg {...svgProps}>
      <line x1="12" y1="17" x2="12" y2="22" />
      <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
    </svg>
  )
}

function PencilIcon() {
  return (
    <svg {...svgProps}>
      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
    </svg>
  )
}

function ArchiveIcon() {
  return (
    <svg {...svgProps}>
      <rect width="20" height="5" x="2" y="3" rx="1" />
      <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" />
      <path d="M10 12h4" />
    </svg>
  )
}

function UnarchiveIcon() {
  return (
    <svg {...svgProps}>
      <rect width="20" height="5" x="2" y="3" rx="1" />
      <path d="M4 8v11a2 2 0 0 0 2 2h2" />
      <path d="M20 8v11a2 2 0 0 1-2 2h-2" />
      <path d="m9 15 3-3 3 3" />
      <path d="M12 12v9" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg {...svgProps}>
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </svg>
  )
}

function DotsIcon() {
  return (
    <svg {...svgProps} fill="currentColor" stroke="none">
      <circle cx="12" cy="5" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="12" cy="19" r="1.7" />
    </svg>
  )
}

function FolderIcon() {
  return (
    <svg {...svgProps}>
      <path d={FOLDER_PATH} />
    </svg>
  )
}

function FolderMinusIcon() {
  return (
    <svg {...svgProps}>
      <path d={FOLDER_PATH} />
      <line x1="9" y1="13" x2="15" y2="13" />
    </svg>
  )
}

function ArrowLeftIcon() {
  return (
    <svg {...svgProps}>
      <line x1="19" y1="12" x2="5" y2="12" />
      <polyline points="12 19 5 12 12 5" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg {...svgProps}>
      <polyline points="20 6 9 17 4 12" />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg {...svgProps}>
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  )
}

export default function ChatItem({
  chat,
  active,
  archivedView,
  moveFolders = [],
  onSelect,
  onChange,
  onDelete,
  onFolderCreate,
}) {
  // menu = { top, bottom, right, panel }  (the three-dot button's position, and which panel is open)
  const [menu, setMenu] = useState(null)
  const [renaming, setRenaming] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [draft, setDraft] = useState('')
  const [creatingFolder, setCreatingFolder] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const menuRef = useRef(null)
  const buttonRef = useRef(null)
  const renameRef = useRef(null)
  const cancelled = useRef(false)
  const menuOpen = menu !== null

  useEffect(() => {
    if (!menuOpen) return
    function close(e) {
      if (menuRef.current?.contains(e.target)) return
      if (buttonRef.current?.contains(e.target)) return
      setMenu(null)
    }
    function closeOnResize() {
      setMenu(null)
    }
    function closeOnScroll(e) {
      // scrolling the folder list inside the menu must not close the menu
      if (menuRef.current?.contains(e.target)) return
      setMenu(null)
    }
    document.addEventListener('mousedown', close)
    window.addEventListener('resize', closeOnResize)
    window.addEventListener('scroll', closeOnScroll, true)
    return () => {
      document.removeEventListener('mousedown', close)
      window.removeEventListener('resize', closeOnResize)
      window.removeEventListener('scroll', closeOnScroll, true)
    }
  }, [menuOpen])

  useEffect(() => {
    if (renaming && renameRef.current) {
      renameRef.current.focus()
      renameRef.current.select()
    }
  }, [renaming])

  function openMenu(e) {
    e.stopPropagation()
    if (menu) {
      setMenu(null)
      return
    }
    const rect = e.currentTarget.getBoundingClientRect()
    setCreatingFolder(false)
    setNewFolderName('')
    setMenu({ top: rect.top, bottom: rect.bottom, right: rect.right, panel: 'main' })
  }

  // Opens below the dots; if there is no room, it sticks above them instead (no gap).
  function menuPlace() {
    const folderPanel = menu.panel === 'folders'
    const width = folderPanel ? 220 : 170
    const height = folderPanel ? 300 : archivedView ? 96 : chat.folder ? 250 : 214
    const left = Math.max(8, menu.right - width)
    if (menu.bottom + height > window.innerHeight) {
      return { bottom: window.innerHeight - menu.top + 4, left }
    }
    return { top: menu.bottom + 4, left }
  }

  function handlePin() {
    setMenu(null)
    onChange(chat.id, { pinned: !chat.pinned })
  }

  function handleStartRename() {
    setMenu(null)
    cancelled.current = false
    setDraft(chat.title || '')
    setRenaming(true)
  }

  function handleArchive() {
    setMenu(null)
    onChange(chat.id, { archived: true })
  }

  function handleUnarchive() {
    setMenu(null)
    onChange(chat.id, { archived: false })
  }

  function handleDelete() {
    setMenu(null)
    setConfirming(true)
  }

  function handleConfirmDelete() {
    setConfirming(false)
    onDelete(chat.id)
  }

  function handleMoveStart() {
    setCreatingFolder(false)
    setNewFolderName('')
    setMenu({ ...menu, panel: 'folders' })
  }

  function handleMoveTo(folderId) {
    setMenu(null)
    onChange(chat.id, { folder: folderId })
  }

  function handleMoveRemove() {
    setMenu(null)
    onChange(chat.id, { folder: null })
  }

  async function handleMoveNewFolderSubmit() {
    const name = newFolderName.trim()
    if (!name) return
    const created = await onFolderCreate(name)
    if (!created) return
    setMenu(null)
    onChange(chat.id, { folder: created.id })
  }

  function handleMoveNewFolderKey(e) {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleMoveNewFolderSubmit()
    } else if (e.key === 'Escape') {
      setCreatingFolder(false)
      setNewFolderName('')
    }
  }

  function finishRename() {
    setRenaming(false)
    const title = draft.trim()
    if (!cancelled.current && title && title !== chat.title) {
      onChange(chat.id, { title })
    }
  }

  function handleRenameKey(e) {
    if (e.key === 'Enter') {
      e.preventDefault()
      e.target.blur()
    } else if (e.key === 'Escape') {
      cancelled.current = true
      e.target.blur()
    }
  }

  return (
    <div
      className={'aig-chat-item' + (active ? ' aig-active' : '')}
      onClick={() => !renaming && onSelect(chat.id)}
    >
      {chat.pinned && !archivedView && (
        <span className="aig-pin-mark">
          <PinIcon />
        </span>
      )}

      {renaming ? (
        <input
          ref={renameRef}
          className="aig-rename-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleRenameKey}
          onBlur={finishRename}
          onClick={(e) => e.stopPropagation()}
        />
      ) : (
        <span className="aig-chat-title">{chat.title}</span>
      )}

      {!renaming && (
        <button
          ref={buttonRef}
          type="button"
          className={'aig-dots' + (menu ? ' aig-dots-open' : '')}
          onClick={openMenu}
          aria-label="Chat options"
        >
          <DotsIcon />
        </button>
      )}

      {menu && (
        <div
          ref={menuRef}
          className={'aig-menu' + (menu.panel === 'folders' ? ' aig-menu-wide' : '')}
          style={menuPlace()}
          onClick={(e) => e.stopPropagation()}
        >
          {menu.panel === 'folders' ? (
            <>
              <button
                type="button"
                className="aig-menu-head"
                onClick={() => setMenu({ ...menu, panel: 'main' })}
              >
                <ArrowLeftIcon />
                Move to folder
              </button>

              <div className="aig-menu-list">
                {moveFolders.length === 0 && <div className="aig-menu-empty">No folders yet</div>}
                {moveFolders.map((folder) => (
                  <button
                    key={folder.id}
                    type="button"
                    className="aig-menu-item"
                    disabled={folder.id === chat.folder}
                    onClick={() => handleMoveTo(folder.id)}
                  >
                    <FolderIcon />
                    <span className="aig-menu-folder-name">{folder.name}</span>
                    {folder.id === chat.folder ? (
                      <CheckIcon />
                    ) : (
                      <span className="aig-menu-folder-count">{folder.count}</span>
                    )}
                  </button>
                ))}
              </div>

              <div className="aig-menu-sep" />

              {creatingFolder ? (
                <div className="aig-menu-newrow">
                  <input
                    autoFocus
                    className="aig-rename-input"
                    placeholder="Folder name"
                    maxLength={100}
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onKeyDown={handleMoveNewFolderKey}
                  />
                </div>
              ) : (
                <button type="button" className="aig-menu-item" onClick={() => setCreatingFolder(true)}>
                  <PlusIcon />
                  New folder
                </button>
              )}
            </>
          ) : (
            <>
              {archivedView ? (
                <button type="button" className="aig-menu-item" onClick={handleUnarchive}>
                  <UnarchiveIcon />
                  Unarchive
                </button>
              ) : (
                <>
                  <button type="button" className="aig-menu-item" onClick={handlePin}>
                    <PinIcon />
                    {chat.pinned ? 'Unpin' : 'Pin'}
                  </button>
                  <button type="button" className="aig-menu-item" onClick={handleStartRename}>
                    <PencilIcon />
                    Rename
                  </button>
                  <button type="button" className="aig-menu-item" onClick={handleMoveStart}>
                    <FolderIcon />
                    Move to folder
                  </button>
                  {chat.folder && (
                    <button type="button" className="aig-menu-item" onClick={handleMoveRemove}>
                      <FolderMinusIcon />
                      Remove from folder
                    </button>
                  )}
                  <button type="button" className="aig-menu-item" onClick={handleArchive}>
                    <ArchiveIcon />
                    Archive
                  </button>
                </>
              )}
              <button type="button" className="aig-menu-item aig-menu-danger" onClick={handleDelete}>
                <TrashIcon />
                Delete
              </button>
            </>
          )}
        </div>
      )}

      {confirming && (
        <ConfirmDialog
          title="Delete chat?"
          message="Are you sure you want to delete this chat? All its messages and files will be permanently removed and can't be recovered."
          confirmLabel="Delete"
          onConfirm={handleConfirmDelete}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  )
}