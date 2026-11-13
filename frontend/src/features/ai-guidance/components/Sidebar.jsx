import { useEffect, useRef, useState } from 'react'
import ChatItem from './ChatItem'
import FolderItem from './FolderItem'
import SettingsModal from './SettingsModal'

function groupChats(chats) {
  const sorted = [...chats].sort((a, b) => new Date(b.created) - new Date(a.created))
  const today = new Date().toDateString()
  const yesterday = new Date(Date.now() - 86400000).toDateString()

  const groups = [
    { label: 'Pinned', items: [] },
    { label: 'Today', items: [] },
    { label: 'Yesterday', items: [] },
    { label: 'Earlier', items: [] },
  ]

  sorted.forEach((chat) => {
    if (chat.pinned) {
      groups[0].items.push(chat)
      return
    }
    const day = new Date(chat.created).toDateString()
    if (day === today) groups[1].items.push(chat)
    else if (day === yesterday) groups[2].items.push(chat)
    else groups[3].items.push(chat)
  })

  return groups.filter((g) => g.items.length > 0)
}

const iconProps = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
}

const FOLDER_PATH =
  'M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z'

function SearchBox({ value, onChange, placeholder }) {
  return (
    <div className="aig-search-box">
      <svg {...iconProps} width="16" height="16">
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.3-4.3" />
      </svg>
      <input
        className="aig-search"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}

function BackButton({ label, onBack }) {
  return (
    <button className="aig-back" onClick={onBack}>
      <svg {...iconProps}>
        <line x1="19" y1="12" x2="5" y2="12" />
        <polyline points="12 19 5 12 12 5" />
      </svg>
      {label}
    </button>
  )
}

// The text box that opens at the top of the folder list when "New folder" is clicked.
function NewFolderRow({ onCreate, onClose }) {
  const [name, setName] = useState('')
  const inputRef = useRef(null)
  const finished = useRef(false)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  function finishFolderCreate(save) {
    if (finished.current) return
    finished.current = true
    const trimmed = name.trim()
    if (save && trimmed) onCreate(trimmed)
    onClose()
  }

  function handleFolderCreateKey(e) {
    if (e.key === 'Enter') {
      e.preventDefault()
      finishFolderCreate(true)
    } else if (e.key === 'Escape') {
      finishFolderCreate(false)
    }
  }

  return (
    <div className="aig-folder-new-row">
      <svg {...iconProps} width="16" height="16">
        <path d={FOLDER_PATH} />
      </svg>
      <input
        ref={inputRef}
        className="aig-rename-input"
        placeholder="Folder name"
        value={name}
        maxLength={100}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={handleFolderCreateKey}
        onBlur={() => finishFolderCreate(true)}
      />
    </div>
  )
}

export default function Sidebar({
  chats,
  archivedChats,
  folders,
  activeId,
  onSelect,
  onNewChat,
  onChatChange,
  onDeleteChat,
  onFolderCreate,
  onFolderRename,
  onFolderDelete,
  onDeleteChats,
}) {
  const [view, setView] = useState('main') // 'main' | 'folders' | 'archived'
  const [search, setSearch] = useState('')
  const [folderSearch, setFolderSearch] = useState('')
  const [archivedSearch, setArchivedSearch] = useState('')
  const [openFolderIds, setOpenFolderIds] = useState([])
  const [creatingFolder, setCreatingFolder] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const has = (text, query) => (text || '').toLowerCase().includes(query.toLowerCase())

  // a chat inside a folder shows only in its folder (pinned chats stay in "Pinned")
  const mainChats = chats.filter((c) => (c.pinned || !c.folder) && has(c.title, search))
  const groups = groupChats(mainChats)

  const archivedSorted = [...archivedChats]
    .filter((c) => has(c.title, archivedSearch))
    .sort((a, b) => new Date(b.created) - new Date(a.created))

  // newest folder on top
  const shownFolders = [...folders]
    .filter((f) => has(f.name, folderSearch))
    .sort((a, b) => new Date(b.created) - new Date(a.created) || b.id - a.id)

  const chatsInFolder = (folderId) =>
    chats
      .filter((c) => c.folder === folderId && !c.pinned)
      .sort((a, b) => new Date(b.created) - new Date(a.created))

  // every chat linked to the folder: normal, pinned and archived
  const totalInFolder = (folderId) =>
    chats.filter((c) => c.folder === folderId).length +
    archivedChats.filter((c) => c.folder === folderId).length

  // the list shown in a chat's "Move to folder" menu: all folders, newest first, with their chat count
  const moveFolders = [...folders]
    .sort((a, b) => new Date(b.created) - new Date(a.created) || b.id - a.id)
    .map((f) => ({ ...f, count: totalInFolder(f.id) }))

  function toggleFolder(id) {
    setOpenFolderIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  function renderChatItem(chat, archivedView) {
    return (
      <ChatItem
        key={chat.id}
        chat={chat}
        archivedView={archivedView}
        active={chat.id === activeId}
        onSelect={onSelect}
        onChange={onChatChange}
        onDelete={onDeleteChat}
        moveFolders={moveFolders}
        onFolderCreate={onFolderCreate}
      />
    )
  }

  return (
    <aside className="aig-sidebar">
      <div className="aig-sidebar-title">AI Guidance</div>

      {view === 'archived' && (
        <>
          <BackButton label="Archived chats" onBack={() => setView('main')} />
          <SearchBox value={archivedSearch} onChange={setArchivedSearch} placeholder="Search archived chats" />
          <div className="aig-chat-list">
            {archivedSorted.length === 0 && (
              <div className="aig-empty">{archivedChats.length === 0 ? 'No archived chats' : 'No chats found'}</div>
            )}
            {archivedSorted.map((chat) => renderChatItem(chat, true))}
          </div>
        </>
      )}

      {view === 'folders' && (
        <>
          <BackButton label="Folders" onBack={() => setView('main')} />
          <SearchBox value={folderSearch} onChange={setFolderSearch} placeholder="Search folders" />

          <button type="button" className="aig-new-chat" onClick={() => setCreatingFolder(true)}>
            <svg {...iconProps} width="16" height="16">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            New folder
          </button>

          <div className="aig-chat-list">
            {creatingFolder && (
              <NewFolderRow onCreate={onFolderCreate} onClose={() => setCreatingFolder(false)} />
            )}
            {shownFolders.length === 0 && !creatingFolder && (
              <div className="aig-empty">{folders.length === 0 ? 'No folders yet' : 'No folders found'}</div>
            )}
            {shownFolders.map((folder) => {
              const open = openFolderIds.includes(folder.id)
              const inside = chatsInFolder(folder.id)
              return (
                <div key={folder.id}>
                  <FolderItem
                    folder={folder}
                    shownCount={inside.length}
                    totalChats={totalInFolder(folder.id)}
                    open={open}
                    onToggle={toggleFolder}
                    onRename={onFolderRename}
                    onDelete={onFolderDelete}
                  />
                  {open && (
                    <div className="aig-folder-chats">
                      {inside.length === 0 && <div className="aig-empty">No chats in this folder</div>}
                      {inside.map((chat) => renderChatItem(chat, false))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}

      {view === 'main' && (
        <>
          <button className="aig-new-chat" onClick={onNewChat}>
            <svg {...iconProps} width="16" height="16">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            New chat
          </button>

          <SearchBox value={search} onChange={setSearch} placeholder="Search chats" />

          <button className="aig-nav-row" onClick={() => setView('folders')}>
            <svg {...iconProps}>
              <path d={FOLDER_PATH} />
            </svg>
            <span className="aig-archived-label">Folders</span>
            <span className="aig-archived-count">{folders.length}</span>
            <svg {...iconProps} width="16" height="16">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>

          <button className="aig-nav-row" onClick={() => setView('archived')}>
            <svg {...iconProps}>
              <rect width="20" height="5" x="2" y="3" rx="1" />
              <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" />
              <path d="M10 12h4" />
            </svg>
            <span className="aig-archived-label">Archived chats</span>
            <span className="aig-archived-count">{archivedChats.length}</span>
            <svg {...iconProps} width="16" height="16">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>

          <div className="aig-chat-list">
            {groups.length === 0 && <div className="aig-empty">No chats found</div>}
            {groups.map((group) => (
              <div key={group.label}>
                <div className="aig-group-label">{group.label}</div>
                {group.items.map((chat) => renderChatItem(chat, false))}
              </div>
            ))}
          </div>
        </>
      )}
      <button type="button" className="aig-nav-row aig-settings-row" onClick={() => setSettingsOpen(true)}>
        <svg {...iconProps}>
          <line x1="4" y1="21" x2="4" y2="14" />
          <line x1="4" y1="10" x2="4" y2="3" />
          <line x1="12" y1="21" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12" y2="3" />
          <line x1="20" y1="21" x2="20" y2="16" />
          <line x1="20" y1="12" x2="20" y2="3" />
          <line x1="1" y1="14" x2="7" y2="14" />
          <line x1="9" y1="8" x2="15" y2="8" />
          <line x1="17" y1="16" x2="23" y2="16" />
        </svg>
        <span className="aig-archived-label">Settings</span>
      </button>

      {settingsOpen && (
        <SettingsModal
          chats={[...chats, ...archivedChats]}
          folders={folders}
          onDeleteChats={onDeleteChats}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </aside>
  )
}