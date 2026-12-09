import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from '../notificationsApi'

function reply(body, ok = true, status = 200) {
  return { ok, status, json: async () => body }
}

describe('notificationsApi', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('fetchUnreadCount returns the number and calls the right address', async () => {
    fetch.mockResolvedValue(reply({ count: 3 }))
    expect(await fetchUnreadCount()).toBe(3)
    expect(fetch.mock.calls[0][0]).toBe('/api/notifications/unread-count/')
  })

  it('fetchNotifications returns the rows', async () => {
    fetch.mockResolvedValue(reply({ results: [{ id: 1 }, { id: 2 }] }))
    expect(await fetchNotifications()).toEqual([{ id: 1 }, { id: 2 }])
    expect(fetch.mock.calls[0][0]).toBe('/api/notifications/')
  })

  it('fetchNotifications with unreadOnly asks for ?unread=1', async () => {
    fetch.mockResolvedValue(reply({ results: [] }))
    await fetchNotifications({ unreadOnly: true })
    expect(fetch.mock.calls[0][0]).toBe('/api/notifications/?unread=1')
  })

  it('markNotificationRead sends POST to the right address', async () => {
    fetch.mockResolvedValue(reply({ id: 7, is_read: true }))
    await markNotificationRead(7)
    expect(fetch.mock.calls[0][0]).toBe('/api/notifications/7/read/')
    expect(fetch.mock.calls[0][1].method).toBe('POST')
  })

  it('markAllNotificationsRead sends POST', async () => {
    fetch.mockResolvedValue(reply({ updated: 2 }))
    await markAllNotificationsRead()
    expect(fetch.mock.calls[0][0]).toBe('/api/notifications/read-all/')
    expect(fetch.mock.calls[0][1].method).toBe('POST')
  })

  it('a server refusal throws an error with the status', async () => {
    fetch.mockResolvedValue(reply({ detail: 'Forbidden.' }, false, 403))
    await expect(fetchUnreadCount()).rejects.toMatchObject({ status: 403, message: 'Forbidden.' })
  })

  it('a network failure throws status 0', async () => {
    fetch.mockRejectedValue(new TypeError('network down'))
    await expect(fetchUnreadCount()).rejects.toMatchObject({ status: 0 })
  })
})
