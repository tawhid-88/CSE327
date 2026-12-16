import { useEffect, useRef, useState } from 'react'
import StepCards from './StepCards'
import CopyButton from './CopyButton'
import PaperclipIcon from './PaperclipIcon'

function renderBold(value) {
  const text = typeof value === 'string' ? value : ''
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : (
      part
    ),
  )
}

function parseReply(value) {
  const text = typeof value === 'string' ? value : ''
  const intro = []
  const steps = []

  text.split('\n').forEach((line) => {
    const item = line.match(/^\s*(\d+)\.\s+(.*)$/)
    if (item) {
      let title = item[2]
      let detail = ''
      const bold = item[2].match(/^\*\*(.+?)\*\*\s*[-–—:]?\s*(.*)$/)
      if (bold) {
        title = bold[1]
        detail = bold[2]
      }
      steps.push({ title: title.replace(/\*\*/g, ''), detail: detail.replace(/\*\*/g, '') })
    } else if (steps.length === 0) {
      intro.push(line)
    } else if (line.trim()) {
      const last = steps[steps.length - 1]
      last.detail += (last.detail ? ' ' : '') + line.trim().replace(/\*\*/g, '')
    }
  })

  return { intro: intro.join('\n').trim(), steps }
}

export default function MessageBubble({ message, hasLater = false, onEdit, editDisabled = false }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const editRef = useRef(null)

  const isUser = message?.role === 'user'
  const files = message?.attachments || []
  // a message that is still being sent has a temporary id (text), so it cannot be edited yet
  const canEdit = isUser && typeof onEdit === 'function' && typeof message?.id === 'number'

  // the edit box grows with the text (up to 240px)
  useEffect(() => {
    const box = editRef.current
    if (!editing || !box) return
    box.style.height = 'auto'
    box.style.height = Math.min(box.scrollHeight, 240) + 'px'
  }, [draft, editing])

  useEffect(() => {
    const box = editRef.current
    if (!editing || !box) return
    box.focus()
    box.setSelectionRange(box.value.length, box.value.length)
  }, [editing])

  function handleEditStart() {
    setDraft(message.text || '')
    setEditing(true)
  }

  function handleEditCancel() {
    if (!saving) setEditing(false)
  }

  async function handleEditSave() {
    const text = draft.trim()
    if (saving || (!text && files.length === 0)) return
    if (text === (message.text || '').trim()) {
      setEditing(false) // nothing changed: no new answer needed
      return
    }
    setSaving(true)
    const ok = await onEdit(message.id, text)
    setSaving(false)
    if (ok) setEditing(false)
  }

  function handleEditKey(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleEditSave()
    } else if (e.key === 'Escape') {
      handleEditCancel()
    }
  }

  // A missing message must never crash the chat: rendering nothing is safe,
  // while reading message.text on undefined used to blank the whole page.
  if (!message || typeof message !== 'object') return null

  if (isUser) {
    return (
      <div className="aig-message aig-message-user">
        <div className="aig-user-col">
          {files.map((a, i) => (
            <span key={a.id || i} className="aig-file-chip">
              <PaperclipIcon />{a.filename}
            </span>
          ))}

          {editing ? (
            <div className="aig-edit-box">
              <textarea
                ref={editRef}
                className="aig-edit-input"
                rows={1}
                value={draft}
                disabled={saving}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleEditKey}
              />
              {hasLater && (
                <p className="aig-edit-warn">Messages after this one will be replaced with a new answer.</p>
              )}
              <div className="aig-edit-actions">
                <button type="button" className="aig-edit-cancel" onClick={handleEditCancel} disabled={saving}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="aig-edit-save"
                  onClick={handleEditSave}
                  disabled={saving || (!draft.trim() && files.length === 0)}
                >
                  {saving ? 'Sending...' : 'Save and send'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {message.text && <div className="aig-bubble">{message.text}</div>}
              {(message.text || canEdit) && (
                <div className="aig-actions">
                  {message.text && <CopyButton text={message.text} />}
                  {canEdit && (
                    <button
                      type="button"
                      className="aig-copy"
                      onClick={handleEditStart}
                      disabled={editDisabled}
                      aria-label="Edit message"
                      title="Edit"
                    >
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                      </svg>
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    )
  }

  const { intro, steps } = parseReply(message.text)
  const hasSteps = steps.length >= 2

  return (
    <div className="aig-message aig-message-model">
      <div className="aig-gemini-avatar">✦</div>
      <div className="aig-reply-col">
        <div className="aig-reply">
          {hasSteps ? (
            <>
              {intro && <div className="aig-bubble">{renderBold(intro)}</div>}
              <StepCards steps={steps} />
            </>
          ) : (
            <div className="aig-bubble">{renderBold(message.text)}</div>
          )}
        </div>
        {message.text && <CopyButton text={message.text} />}
      </div>
    </div>
  )
}