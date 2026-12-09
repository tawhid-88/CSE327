import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearNotifications } from '../notificationsApi'

describe('clearNotifications', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends POST to the clear address and returns the answer', async () => {
    fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ deleted: 3 }) })
    const data = await clearNotifications()
    expect(fetch.mock.calls[0][0]).toBe('/api/notifications/clear/')
    expect(fetch.mock.calls[0][1].method).toBe('POST')
    expect(data).toEqual({ deleted: 3 })
  })
})
