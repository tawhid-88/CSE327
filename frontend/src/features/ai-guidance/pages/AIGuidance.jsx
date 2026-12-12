import { useEffect, useState } from 'react'
import '../AIGuidance.css'
import {
  getChats, getFolders, updateChat, deleteChat, createFolder, updateFolder, deleteFolder,
  deleteManyChats,
} from '../api'
import { useAuth } from '../../accounts'
import { AppShell } from '../../shell'
import Sidebar from '../components/Sidebar'
import ChatWindow from '../components/ChatWindow'

export default function AIGuidance() {
  const { user } = useAuth()
  const [chats, setChats] = useState([])
  const [folders, setFolders] = useState([])
  const [activeId, setActiveId] = useState(null)
  const [windowKey, setWindowKey] = useState(0)

  useEffect(() => {
    if (user) {
      getChats().then(setChats)
      getFolders().then(setFolders)
    }
  }, [user])

  function handleSelect(id) {
    setActiveId(id)
    setWindowKey((k) => k + 1)
  }

  function handleNewChat() {
    setActiveId(null)
    setWindowKey((k) => k + 1)
  }

  function handleChatUpdated(updated) {
    setChats((prev) => {
      if (prev.some((c) => c.id === updated.id)) {
        return prev.map((c) => (c.id === updated.id ? updated : c))
      }
      return [updated, ...prev]
    })
    setActiveId(updated.id)
  }

  async function handleChatChange(id, changes) {
    try {
      await updateChat(id, changes)
    } catch {
      return
    }
    setChats((prev) => prev.map((c) => (c.id === id ? { ...c, ...changes } : c)))
    if (changes.archived && id === activeId) handleNewChat()
  }

  async function handleDeleteChat(id) {
    try {
      await deleteChat(id)
    } catch {
      return
    }
    setChats((prev) => prev.filter((c) => c.id !== id))
    if (id === activeId) handleNewChat()
  }

  async function handleFolderCreate(name) {
    try {
      const created = await createFolder(name)
      setFolders((prev) => [...prev, created])
      return created
    } catch {
      return null
    }
  }

  async function handleFolderRename(id, name) {
    try {
      const saved = await updateFolder(id, { name })
      setFolders((prev) => prev.map((f) => (f.id === id ? saved : f)))
    } catch {
      return
    }
  }

  async function handleFolderDelete(id, deleteChats) {
    try {
      await deleteFolder(id, deleteChats)
    } catch {
      return
    }
    const activeInside = chats.find((c) => c.id === activeId)?.folder === id
    setFolders((prev) => prev.filter((f) => f.id !== id))
    setChats((prev) =>
      deleteChats
        ? prev.filter((c) => c.folder !== id)
        : prev.map((c) => (c.folder === id ? { ...c, folder: null } : c)),
    )
    if (deleteChats && activeInside) handleNewChat()
  }

  async function handleChatsDeleteMany(options) {
    const result = await deleteManyChats(options)
    const [freshChats, freshFolders] = await Promise.all([getChats(), getFolders()])
    setChats(freshChats)
    setFolders(freshFolders)
    if (activeId !== null && !freshChats.some((c) => c.id === activeId)) handleNewChat()
    return result
  }

  const visibleChats = chats.filter((c) => !c.archived)
  const archivedChats = chats.filter((c) => c.archived)
  const activeChat = chats.find((c) => c.id === activeId) || null

  return (
    <AppShell
      sidebarToggleLabel="Chats"
      sidebar={({ closeExtra }) => (
        <Sidebar
          chats={visibleChats}
          archivedChats={archivedChats}
          folders={folders}
          onFolderCreate={handleFolderCreate}
          onFolderRename={handleFolderRename}
          onFolderDelete={handleFolderDelete}
          onDeleteChats={handleChatsDeleteMany}
          activeId={activeId}
          onSelect={(id) => {
            handleSelect(id)
            closeExtra()
          }}
          onNewChat={() => {
            handleNewChat()
            closeExtra()
          }}
          onChatChange={handleChatChange}
          onDeleteChat={handleDeleteChat}
        />
      )}
    >
      <div className="aig-main">
        <ChatWindow key={windowKey} chat={activeChat} onChatUpdated={handleChatUpdated} />
      </div>
    </AppShell>
  )
}