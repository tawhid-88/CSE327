import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import DeleteChatsDialog from './DeleteChatsDialog'
import MemorySection from './MemorySection'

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

// To add a new settings item later: add one entry here and show its content below.
const SECTIONS = [
  {
    id: 'chats',
    label: 'Chats',
    icon: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  },
  {
    id: 'memory',
    label: 'Memory',
    icon: <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />,
  },
]

export default function SettingsModal({ chats, folders, onDeleteChats, onClose }) {
  const [section, setSection] = useState('chats')
  const [deleting, setDeleting] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    function handleSettingsKey(e) {
      if (e.key !== 'Escape') return
      // a popup on top of Settings is open: it closes itself first
      if (document.querySelector('.aig-modal-overlay')) return
      onClose()
    }
    document.addEventListener('keydown', handleSettingsKey)
    return () => document.removeEventListener('keydown', handleSettingsKey)
  }, [onClose])

  function handleChatsDeleted(result) {
    setDeleting(false)
    const parts = []
    if (result.chats > 0) parts.push(`${result.chats} chat${result.chats === 1 ? '' : 's'}`)
    if (result.folders > 0) parts.push(`${result.folders} folder${result.folders === 1 ? '' : 's'}`)
    setNotice(parts.length ? `Deleted ${parts.join(' and ')}.` : 'Nothing was deleted.')
  }

  const current = SECTIONS.find((s) => s.id === section)

  return createPortal(
    <div
      className="aig-settings-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="aig-settings" role="dialog" aria-modal="true" aria-labelledby="aig-settings-title">
        <nav className="aig-settings-nav" aria-label="Settings sections">
          <h2 className="aig-settings-title" id="aig-settings-title">Settings</h2>
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={'aig-settings-tab' + (s.id === section ? ' aig-settings-tab-active' : '')}
              aria-current={s.id === section ? 'page' : undefined}
              onClick={() => setSection(s.id)}
            >
              <svg {...iconProps}>{s.icon}</svg>
              {s.label}
            </button>
          ))}
        </nav>

        <div className="aig-settings-body">
          <div className="aig-settings-head">
            <h3 className="aig-settings-heading">{current.label}</h3>
            <button type="button" className="aig-settings-close" onClick={onClose} aria-label="Close settings">
              <svg {...iconProps}>
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          <div className="aig-settings-content">
            {section === 'memory' && <MemorySection />}
            {section === 'chats' && (
              <>
                {notice && <p className="aig-settings-notice" role="status">{notice}</p>}
                <div className="aig-settings-item">
                  <div>
                    <div className="aig-settings-label">Delete chats</div>
                    <div className="aig-settings-hint">
                      Choose which chats to delete: pinned, archived, folders or regular chats.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="aig-settings-danger"
                    disabled={chats.length === 0 && folders.length === 0}
                    onClick={() => {
                      setNotice('')
                      setDeleting(true)
                    }}
                  >
                    Delete...
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {deleting && (
        <DeleteChatsDialog
          chats={chats}
          folders={folders}
          onDelete={onDeleteChats}
          onDone={handleChatsDeleted}
          onClose={() => setDeleting(false)}
        />
      )}
    </div>,
    document.body,
  )
}