// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../notificationsApi'
import useNotifications, { POLL_MS } from '../useNotifications'

vi.mock('../notificationsApi', () => ({
  fetchUnreadCount: vi.fn(),
  fetchNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}))

function setVisibility(value) {
  Object.defineProperty(document, 'visibilityState', { value, configurable: true })
}

async function pass(ms) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

const ROWS = [
  { id: 1, title: 'a', is_read: false },
  { id: 2, title: 'b', is_read: false },
]

describe('useNotifications', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    setVisibility('visible')
  })
  afterEach(() => {
    vi.useRealTimers()
    delete document.visibilityState
  })

  it('loads the unread count when it starts', async () => {
    api.fetchUnreadCount.mockResolvedValue(2)
    const { result } = renderHook(() => useNotifications())
    await pass(0)
    expect(result.current.count).toBe(2)
  })

  it('asks again every 45 seconds', async () => {
    api.fetchUnreadCount.mockResolvedValue(1)
    renderHook(() => useNotifications())
    await pass(0)
    expect(api.fetchUnreadCount).toHaveBeenCalledTimes(1)
    await pass(POLL_MS)
    expect(api.fetchUnreadCount).toHaveBeenCalledTimes(2)
    await pass(POLL_MS)
    expect(api.fetchUnreadCount).toHaveBeenCalledTimes(3)
  })

  it('does not ask while the tab is hidden, and asks when it is visible again', async () => {
    api.fetchUnreadCount.mockResolvedValue(1)
    renderHook(() => useNotifications())
    await pass(0)
    setVisibility('hidden')
    await pass(POLL_MS * 2)
    expect(api.fetchUnreadCount).toHaveBeenCalledTimes(1)
    setVisibility('visible')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(api.fetchUnreadCount).toHaveBeenCalledTimes(2)
  })

  it('stops asking after the server says not logged in (403)', async () => {
    api.fetchUnreadCount.mockRejectedValue(Object.assign(new Error('no'), { status: 403 }))
    renderHook(() => useNotifications())
    await pass(0)
    await pass(POLL_MS * 3)
    expect(api.fetchUnreadCount).toHaveBeenCalledTimes(1)
  })

  it('loadList fills the items', async () => {
    api.fetchUnreadCount.mockResolvedValue(2)
    api.fetchNotifications.mockResolvedValue(ROWS)
    const { result } = renderHook(() => useNotifications())
    await pass(0)
    await act(async () => {
      await result.current.loadList()
    })
    expect(result.current.items).toEqual(ROWS)
    expect(result.current.error).toBe('')
  })

  it('loadList failure sets an error and keeps the old items', async () => {
    api.fetchUnreadCount.mockResolvedValue(2)
    api.fetchNotifications.mockResolvedValueOnce(ROWS)
    const { result } = renderHook(() => useNotifications())
    await pass(0)
    await act(async () => {
      await result.current.loadList()
    })
    api.fetchNotifications.mockRejectedValueOnce(Object.assign(new Error('boom'), { status: 500 }))
    await act(async () => {
      await result.current.loadList()
    })
    expect(result.current.error).not.toBe('')
    expect(result.current.items).toEqual(ROWS)
  })

  it('markRead marks one and refreshes the count', async () => {
    api.fetchUnreadCount.mockResolvedValueOnce(2).mockResolvedValue(1)
    api.fetchNotifications.mockResolvedValue(ROWS)
    api.markNotificationRead.mockResolvedValue({})
    const { result } = renderHook(() => useNotifications())
    await pass(0)
    await act(async () => {
      await result.current.loadList()
    })
    await act(async () => {
      await result.current.markRead(1)
    })
    expect(api.markNotificationRead).toHaveBeenCalledWith(1)
    expect(result.current.items.find((n) => n.id === 1).is_read).toBe(true)
    expect(result.current.items.find((n) => n.id === 2).is_read).toBe(false)
    expect(result.current.count).toBe(1)
  })

  it('markAllRead marks all and refreshes the count', async () => {
    api.fetchUnreadCount.mockResolvedValueOnce(2).mockResolvedValue(0)
    api.fetchNotifications.mockResolvedValue(ROWS)
    api.markAllNotificationsRead.mockResolvedValue({})
    const { result } = renderHook(() => useNotifications())
    await pass(0)
    await act(async () => {
      await result.current.loadList()
    })
    await act(async () => {
      await result.current.markAllRead()
    })
    expect(api.markAllNotificationsRead).toHaveBeenCalledTimes(1)
    expect(result.current.items.every((n) => n.is_read)).toBe(true)
    expect(result.current.count).toBe(0)
  })
})
