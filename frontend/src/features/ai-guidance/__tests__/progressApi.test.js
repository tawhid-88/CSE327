// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getProgress } from '../api'

afterEach(() => {
  vi.unstubAllGlobals()
})

function fakeFetch(result) {
  const fn = vi.fn(result)
  vi.stubGlobal('fetch', fn)
  return fn
}

describe('getProgress', () => {
  it('asks the progress address of that chat and returns the step', async () => {
    const fn = fakeFetch(async () => ({ ok: true, json: async () => ({ step: 'Searching the phone directory...' }) }))
    expect(await getProgress(7)).toBe('Searching the phone directory...')
    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn.mock.calls[0][0]).toBe('/api/ai/chats/7/progress/')
  })

  it('returns null when there is no step', async () => {
    fakeFetch(async () => ({ ok: true, json: async () => ({ step: null }) }))
    expect(await getProgress(7)).toBeNull()
  })

  it('returns null when the answer is not ok', async () => {
    fakeFetch(async () => ({ ok: false, json: async () => ({}) }))
    expect(await getProgress(7)).toBeNull()
  })

  it('returns null for an answer that is not a text step', async () => {
    fakeFetch(async () => ({ ok: true, json: async () => ({ step: 5 }) }))
    expect(await getProgress(7)).toBeNull()
  })

  it('returns null and does not throw when the request fails', async () => {
    fakeFetch(async () => {
      throw new Error('offline')
    })
    expect(await getProgress(7)).toBeNull()
  })
})
