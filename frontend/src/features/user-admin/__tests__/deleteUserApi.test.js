import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteUser } from '../userAdminApi'

describe('deleteUser', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends DELETE to the user address and returns true on 204', async () => {
    fetch.mockResolvedValue({ ok: true, status: 204, json: async () => { throw new Error('no body') } })
    expect(await deleteUser(7)).toBe(true)
    expect(fetch.mock.calls[0][0]).toBe('/api/accounts/admin/users/7/')
    expect(fetch.mock.calls[0][1].method).toBe('DELETE')
  })

  it('throws the server message when the delete is refused', async () => {
    fetch.mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ error: 'An admin account cannot be deleted.' }),
    })
    await expect(deleteUser(2)).rejects.toThrow('An admin account cannot be deleted.')
  })
})
