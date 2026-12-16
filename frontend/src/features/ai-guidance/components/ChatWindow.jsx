import { useEffect, useRef, useState } from 'react'
import { getMessages, sendMessageStream, createChat, editMessage, getProgress } from '../api'
import MessageBubble from './MessageBubble'
import PaperclipIcon from './PaperclipIcon'
import CalendarImportWindow from './CalendarImportWindow'

const MAX_FILE_MB = 5
const MAX_FILES = 4

export default function ChatWindow({ chat, onChatUpdated }) {
  const [chatId, setChatId] = useState(chat ? chat.id : null)
  const [startId] = useState(chat ? chat.id : null)
  const [messages, setMessages] = useState([])
  const [loaded, setLoaded] = useState(!chat)
  const [input, setInput] = useState('')
  const [files, setFiles] = useState([])
  const [sending, setSending] = useState(false)
  const [step, setStep] = useState('')
  // the answer as it is being written, before the server saves it
  const [draftReply, setDraftReply] = useState('')
  const [error, setError] = useState('')
  const bottomRef = useRef(null)
  const fileRef = useRef(null)
  const inputRef = useRef(null)
  const [grown, setGrown] = useState(false)
  const [calendarImportAttachmentId, setCalendarImportAttachmentId] = useState(null)

  useEffect(() => {
    if (startId === null) return
    let cancelled = false
    getMessages(startId).then((list) => {
      if (!cancelled) {
        setMessages(list)
        setLoaded(true)
      }
    })
    return () => {
      cancelled = true
    }
  }, [startId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  // while the AI works, ask the server once a second which real step it is on
  useEffect(() => {
    if (!sending || chatId === null) return
    let cancelled = false
    const timer = setInterval(async () => {
      const label = await getProgress(chatId)
      if (!cancelled) setStep(label || '')
    }, 1000)
    return () => {
      cancelled = true
      clearInterval(timer)
      setStep('')
    }
  }, [sending, chatId])

  const isEmpty = loaded && messages.length === 0

  // the text box grows with what you type (up to 200px), then it scrolls
  useEffect(() => {
    const box = inputRef.current
    if (!box) return
    box.style.height = 'auto'
    const next = Math.min(box.scrollHeight, 200)
    box.style.height = next + 'px'
    setGrown(next > 40)
  }, [input, isEmpty])

  function handlePickFile(e) {
    const picked = Array.from(e.target.files)
    e.target.value = ''
    if (picked.length === 0) return
    const tooBig = picked.find((f) => f.size > MAX_FILE_MB * 1024 * 1024)
    if (tooBig) {
      setError(`"${tooBig.name}" is too large (maximum ${MAX_FILE_MB} MB per file).`)
      return
    }
    if (files.length + picked.length > MAX_FILES) {
      setError(`You can attach at most ${MAX_FILES} files to one message.`)
      return
    }
    setError('')
    setFiles((prev) => [...prev, ...picked])
  }

  function removeFile(index) {
    setFiles((prev) => prev.filter((_, i) => i !== index))
  }

  function handleCalendarImportOpen(action) {
    if (action && action.type === 'calendar_import') {
      setCalendarImportAttachmentId(action.attachment_id)
    }
  }

  async function handleSend() {
    const text = input.trim()
    if ((!text && files.length === 0) || sending) return
    const sentFiles = files
    const tempId = 'tmp-' + Date.now()
    setSending(true)
    setError('')
    setInput('')
    setFiles([])
    setMessages((prev) => [
      ...prev,
      {
        id: tempId,
        role: 'user',
        text,
        attachments: sentFiles.map((f) => ({ filename: f.name })),
      },
    ])
    let started = false
    // the saved user message from the stream's `start` event, kept so a `done`
    // payload without one still renders the real message instead of nothing
    let savedUserMessage = null
    try {
      let id = chatId
      if (id === null) {
        const created = await createChat()
        id = created.id
        setChatId(id)
      }
      const data = await sendMessageStream(id, text, sentFiles, {
        onStart: (start) => {
          started = true
          savedUserMessage = start.user_message || null
          // the message is saved now, so show the real one instead of the placeholder
          setMessages((prev) => [
            ...prev.filter((m) => m.id !== tempId),
            savedUserMessage,
          ].filter(Boolean))
          onChatUpdated(start.chat)
        },
        onDelta: (piece) => setDraftReply((prev) => prev + piece),
      })
      // Never put an undefined message into state: MessageBubble reads
      // message.role, so one missing entry blanks the whole page. The `start`
      // event already showed the saved question, so drop it before appending
      // the final pair to avoid showing it twice.
      const finalUserMessage = data.user_message || savedUserMessage
      const finalUserId = finalUserMessage?.id
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId && m.id !== finalUserId),
        finalUserMessage,
        data.reply,
      ].filter(Boolean))
      onChatUpdated(data.chat)
      handleCalendarImportOpen(data.action)
    } catch (err) {
      if (started) {
        // the message reached the server, so it stays on screen; only the answer failed
        setError(err.message)
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== tempId))
        setError(err.message)
        setInput(text)
        setFiles(sentFiles)
      }
    } finally {
      setDraftReply('')
    }
    setSending(false)
  }

  // returns true when the edit worked, so the edit box can close
  async function handleEditMessage(id, text) {
    if (sending) return false
    setSending(true)
    setError('')
    try {
      const data = await editMessage(chatId, id, text)
      setMessages((prev) => {
        const index = prev.findIndex((m) => m.id === id)
        if (index < 0) return prev
        return [...prev.slice(0, index), data.user_message, data.reply]
      })
      handleCalendarImportOpen(data.action)
      setSending(false)
      return true
    } catch (err) {
      setError(err.message)
      setSending(false)
      return false
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const errorBox = error && <div className="aig-chat-error">{error}</div>

  const inputBar = (
    <div className="aig-input-bar">
      <div
        className={
          'aig-input-pill' +
          (files.length > 0 ? ' aig-input-pill-files' : '') +
          (grown ? ' aig-input-pill-grown' : '')
        }
      >
        {files.length > 0 && (
          <div className="aig-file-chip-row">
            {files.map((f, i) => (
              <span className="aig-file-chip" key={f.name + i}>
                <PaperclipIcon />{f.name}
                <button
                  type="button"
                  className="aig-file-chip-x"
                  onClick={() => removeFile(i)}
                  aria-label="Remove file"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          multiple
          accept=".pdf,.txt,.png,.jpg,.jpeg,.webp,.heic,.heif,application/pdf,text/plain,image/png,image/jpeg,image/webp,image/heic,image/heif"
          style={{ display: 'none' }}
          onChange={handlePickFile}
        />
        <button
          type="button"
          className="aig-attach"
          onClick={() => fileRef.current.click()}
          disabled={sending}
          aria-label="Attach a file"
        >
          +
        </button>
        <textarea
          ref={inputRef}
          className="aig-input"
          rows={1}
          autoFocus
          placeholder="Ask AI Guidance anything..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button
          className="aig-send"
          onClick={handleSend}
          disabled={sending || (!input.trim() && files.length === 0)}
        >
          Send
        </button>
      </div>
    </div>
  )

  if (loaded && messages.length === 0) {
    return (
      <div className="aig-chat-window">
        <div className="aig-empty-state">
          <h2>How can I help you today?</h2>
          {errorBox}
          {inputBar}
        </div>
      </div>
    )
  }

  return (
    <div className="aig-chat-window">
      <div className="aig-messages">
        {messages.map((m, i) => (
          <MessageBubble
            key={m.id}
            message={m}
            hasLater={i < messages.length - 1}
            onEdit={handleEditMessage}
            editDisabled={sending}
          />
        ))}
        {sending && draftReply && (
          <MessageBubble message={{ id: 'streaming', role: 'model', text: draftReply }} />
        )}
        {sending && !draftReply && (
          <div className="aig-thinking">{step || 'AI Guidance is thinking...'}</div>
        )}
      {calendarImportAttachmentId !== null && (
        <CalendarImportWindow
          attachmentId={calendarImportAttachmentId}
          onClose={() => setCalendarImportAttachmentId(null)}
        />
      )}
        <div ref={bottomRef} />
      </div>
      {errorBox}
      {inputBar}
    </div>
  )
}