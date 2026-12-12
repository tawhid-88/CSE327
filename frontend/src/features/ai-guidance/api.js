const BASE = '/api/ai'
const ACCOUNTS = '/api/accounts'

export async function getMe() {
  try {
    const res = await fetch(`${ACCOUNTS}/me/`)
    if (!res.ok) return null
    const data = await res.json()
    return data.username || null
  } catch {
    return null
  }
}

export async function login(username, password) {
  const res = await fetch(`${ACCOUNTS}/login/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  if (!res.ok) throw new Error('Wrong username or password')
  const data = await res.json()
  return data.username
}

export async function logout() {
  await fetch(`${ACCOUNTS}/logout/`, { method: 'POST' })
}
export async function getChats() {
  const res = await fetch(`${BASE}/chats/`)
  if (!res.ok) return []
  return res.json()
}

export async function createChat() {
  const res = await fetch(`${BASE}/chats/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  })
  if (!res.ok) throw new Error('Could not create chat')
  return res.json()
}

export async function updateChat(chatId, changes) {
  const res = await fetch(`${BASE}/chats/${chatId}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
  })
  if (!res.ok) throw new Error('Could not update chat')
}

export async function deleteChat(chatId) {
  const res = await fetch(`${BASE}/chats/${chatId}/`, { method: 'DELETE' })
  if (!res.ok) throw new Error('Could not delete chat')
}

export async function getMessages(chatId) {
  const res = await fetch(`${BASE}/chats/${chatId}/messages/`)
  if (!res.ok) return []
  return res.json()
}

export async function sendMessage(chatId, text, files = []) {
  const form = new FormData()
  form.append('text', text)
  for (const f of files) form.append('files', f)
  const res = await fetch(`${BASE}/chats/${chatId}/send/`, {
    method: 'POST',
    body: form,
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || 'Could not send message')
  }
  return res.json()
}

/**
 * Send a message and show the answer while it is being written.
 *
 * The server sends one event per line group (`event: name`, `data: {...}`).
 * `handlers.onStart(data)` runs once with the saved message and chat,
 * `handlers.onDelta(text)` runs for every piece of the answer, and the
 * promise resolves with the same data `sendMessage` returns once the answer
 * is complete. Falls back to the plain endpoint if the browser cannot read
 * a stream.
 */
export async function sendMessageStream(chatId, text, files = [], handlers = {}) {
  const form = new FormData()
  form.append('text', text)
  for (const f of files) form.append('files', f)

  if (typeof TextDecoder === 'undefined') {
    return sendMessage(chatId, text, files)
  }

  const res = await fetch(`${BASE}/chats/${chatId}/send-stream/`, {
    method: 'POST',
    body: form,
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || data.detail || 'Could not send message')
  }
  if (!res.body || !res.body.getReader) return sendMessage(chatId, text, files)

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let result = null
  let failure = null

  function handleFrame(frame) {
    let event = 'message'
    const dataLines = []
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim()
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
    }
    if (dataLines.length === 0) return
    let data
    try {
      data = JSON.parse(dataLines.join('\n'))
    } catch {
      return
    }
    if (event === 'start') handlers.onStart?.(data)
    else if (event === 'delta') handlers.onDelta?.(data.text || '')
    else if (event === 'done') result = data
    else if (event === 'error') failure = new Error(data.detail || 'The assistant could not answer')
  }

  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let cut = buffer.indexOf('\n\n')
    while (cut !== -1) {
      handleFrame(buffer.slice(0, cut))
      buffer = buffer.slice(cut + 2)
      cut = buffer.indexOf('\n\n')
    }
  }
  buffer += decoder.decode()
  if (buffer.trim()) handleFrame(buffer)

  if (failure) throw failure
  if (!result) throw new Error('The assistant could not answer. Please try again.')
  return result
}

export async function getProgress(chatId) {
  try {
    const res = await fetch(`${BASE}/chats/${chatId}/progress/`)
    if (!res.ok) return null
    const data = await res.json()
    return typeof data.step === 'string' && data.step ? data.step : null
  } catch {
    return null
  }
}

export async function getFolders() {
  const res = await fetch(`${BASE}/folders/`)
  if (!res.ok) return []
  return res.json()
}

export async function createFolder(name) {
  const res = await fetch(`${BASE}/folders/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
  if (!res.ok) throw new Error('Could not create folder')
  return res.json()
}

export async function updateFolder(folderId, changes) {
  const res = await fetch(`${BASE}/folders/${folderId}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
  })
  if (!res.ok) throw new Error('Could not update folder')
  return res.json()
}

export async function deleteFolder(folderId, deleteChats = false) {
  const query = deleteChats ? '?delete_chats=1' : ''
  const res = await fetch(`${BASE}/folders/${folderId}/${query}`, { method: 'DELETE' })
  if (!res.ok) throw new Error('Could not delete folder')
}

export async function deleteManyChats(options) {
  const res = await fetch(`${BASE}/chats/delete-many/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  })
  if (!res.ok) throw new Error('Could not delete chats')
  return res.json()
}

export async function getMemories() {
  const res = await fetch(`${BASE}/memory/`)
  if (!res.ok) throw new Error('Could not load notes')
  return res.json()
}

export async function getMemorySetting() {
  const res = await fetch(`${BASE}/memory/setting/`)
  if (!res.ok) throw new Error('Could not load memory setting')
  return res.json()
}

export async function setMemorySetting(enabled) {
  const res = await fetch(`${BASE}/memory/setting/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  })
  if (!res.ok) throw new Error('Could not change memory setting')
  return res.json()
}

export async function deleteManyMemories(options) {
  const res = await fetch(`${BASE}/memory/delete-many/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  })
  if (!res.ok) throw new Error('Could not delete notes')
  return res.json()
}

export async function editMessage(chatId, messageId, text) {
  const res = await fetch(`${BASE}/chats/${chatId}/messages/${messageId}/edit/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Could not edit the message')
  return data
}

export async function calendarImportRead(attachmentId) {
  const form = new FormData()
  form.append('attachment_id', attachmentId)
  const res = await fetch(`${BASE}/calendar-import/read/`, {
    method: 'POST',
    body: form,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || 'Could not read the file')
    err.status = res.status
    throw err
  }
  return data
}

export async function calendarImportSave(rows) {
  const res = await fetch(`${BASE}/calendar-import/save/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rows }),
  })
  const data = await res.json().catch(() => ({}))
  // 400 with an errors list is a normal answer: the window shows each error next to its row
  if (res.status === 400 && Array.isArray(data.errors)) return data
  if (!res.ok) {
    const err = new Error(data.error || 'Could not save the events')
    err.status = res.status
    throw err
  }
  return data
}