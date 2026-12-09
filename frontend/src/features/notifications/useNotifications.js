import { useCallback, useEffect, useRef, useState } from 'react'
import {
  clearNotifications,
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from './notificationsApi'

export const POLL_MS = 45000

function isLoggedOut(err) {
  return Boolean(err) && (err.status === 401 || err.status === 403)
}

// Keeps the unread number fresh and gives the bell its list and its two actions.
export default function useNotifications() {
  const [count, setCount] = useState(0)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const stopped = useRef(false)
  const alive = useRef(true)

  const refreshCount = useCallback(async () => {
    if (stopped.current) return
    try {
      const n = await fetchUnreadCount()
      if (alive.current) setCount(n)
    } catch (err) {
      if (isLoggedOut(err)) stopped.current = true
    }
  }, [])

  useEffect(() => {
    alive.current = true
    refreshCount()
    const tick = () => {
      if (document.visibilityState === 'visible') refreshCount()
    }
    const timer = setInterval(tick, POLL_MS)
    document.addEventListener('visibilitychange', tick)
    return () => {
      alive.current = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [refreshCount])

  const loadList = useCallback(async () => {
    if (stopped.current) return
    setLoading(true)
    setError('')
    try {
      const rows = await fetchNotifications()
      if (alive.current) setItems(rows)
      await refreshCount()
    } catch (err) {
      if (isLoggedOut(err)) stopped.current = true
      if (alive.current) setError('Could not load notifications.')
    } finally {
      if (alive.current) setLoading(false)
    }
  }, [refreshCount])

  const markRead = useCallback(async (id) => {
    try {
      await markNotificationRead(id)
      if (!alive.current) return
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)))
      await refreshCount()
    } catch (err) {
      if (isLoggedOut(err)) stopped.current = true
      if (alive.current) setError('Could not update the notification.')
    }
  }, [refreshCount])

  const markAllRead = useCallback(async () => {
    try {
      await markAllNotificationsRead()
      if (!alive.current) return
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })))
      await refreshCount()
    } catch (err) {
      if (isLoggedOut(err)) stopped.current = true
      if (alive.current) setError('Could not update the notifications.')
    }
  }, [refreshCount])

  const clearAll = useCallback(async () => {
    try {
      await clearNotifications()
      if (!alive.current) return
      setItems([])
      await refreshCount()
    } catch (err) {
      if (isLoggedOut(err)) stopped.current = true
      if (alive.current) setError('Could not clear the notifications.')
    }
  }, [refreshCount])

  return { count, items, loading, error, loadList, markRead, markAllRead, clearAll, refreshCount }
}
