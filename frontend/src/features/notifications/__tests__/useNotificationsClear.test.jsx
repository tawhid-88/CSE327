// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../notificationsApi'
import useNotifications from '../useNotifications'

vi.mock('../notificationsApi', () => ({
  fetchUnreadCount: vi.fn(),
  fetchNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  clearNotifications: vi.fn(),
}))

const ROWS = [
  { id: 1, title: 'a', is_read: false },
  { id: 2, title: 'b', is_read: true },
]

async function pass(ms) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

describe('useNotifications clearAll', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  })
  afterEach(() => {
    vi.useRealTimers()
    delete document.visibilityState
  })

  it('clearAll empties the list and refreshes the count', async () => {
    api.fetchUnreadCount.mockResolvedValueOnce(2).mockResolvedValueOnce(2).mockResolvedValue(0)
    api.fetchNotifications.mockResolvedValue(ROWS)
    api.clearNotifications.mockResolvedValue({ deleted: 2 })
    const { result } = renderHook(() => useNotifications())
    await pass(0)
    await act(async () => {
      await result.current.loadList()
    })
    expect(result.current.items).toEqual(ROWS)
    await act(async () => {
      await result.current.clearAll()
    })
    expect(api.clearNotifications).toHaveBeenCalledTimes(1)
    expect(result.current.items).toEqual([])
    expect(result.current.count).toBe(0)
  })

  it('clearAll failure sets an error and keeps the items', async () => {
    api.fetchUnreadCount.mockResolvedValue(2)
    api.fetchNotifications.mockResolvedValue(ROWS)
    api.clearNotifications.mockRejectedValue(Object.assign(new Error('boom'), { status: 500 }))
    const { result } = renderHook(() => useNotifications())
    await pass(0)
    await act(async () => {
      await result.current.loadList()
    })
    await act(async () => {
      await result.current.clearAll()
    })
    expect(result.current.error).not.toBe('')
    expect(result.current.items).toEqual(ROWS)
  })
})
