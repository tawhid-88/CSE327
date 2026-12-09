// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import NotificationBell from '../components/NotificationBell'
import useNotifications from '../useNotifications'

vi.mock('../useNotifications', () => ({ default: vi.fn() }))

const ROW = {
  id: 1, title: 'Mid-term schedule', text: 'The exam routine is out.',
  link: '/calendar', source: 'calendar', is_read: false, created_at: new Date().toISOString(),
}

function setHook(over = {}) {
  const state = {
    count: 0, items: [], loading: false, error: '',
    loadList: vi.fn(), markRead: vi.fn().mockResolvedValue(undefined),
    markAllRead: vi.fn().mockResolvedValue(undefined),
    clearAll: vi.fn().mockResolvedValue(undefined), ...over,
  }
  useNotifications.mockReturnValue(state)
  return state
}

function renderBell() {
  return render(<MemoryRouter><NotificationBell /></MemoryRouter>)
}

const bellButton = () => screen.getByRole('button', { name: /^Notifications/ })

describe('NotificationBell clear all', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(cleanup)

  it('asks first (Yes / Keep) and does not delete yet', async () => {
    const state = setHook({ count: 1, items: [ROW] })
    renderBell()
    const user = userEvent.setup()
    await user.click(bellButton())
    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(screen.getByText('Delete all?')).toBeTruthy()
    expect(state.clearAll).not.toHaveBeenCalled()
  })

  it('Keep cancels without deleting', async () => {
    const state = setHook({ count: 1, items: [ROW] })
    renderBell()
    const user = userEvent.setup()
    await user.click(bellButton())
    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    expect(screen.queryByText('Delete all?')).toBeNull()
    expect(screen.getByRole('button', { name: 'Clear all' })).toBeTruthy()
    expect(state.clearAll).not.toHaveBeenCalled()
  })

  it('Yes deletes and returns to the normal header', async () => {
    const state = setHook({ count: 1, items: [ROW] })
    renderBell()
    const user = userEvent.setup()
    await user.click(bellButton())
    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    await user.click(screen.getByRole('button', { name: 'Yes' }))
    expect(state.clearAll).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Delete all?')).toBeNull()
  })

  it('Clear all is disabled when there is nothing to clear', async () => {
    setHook({ count: 0, items: [] })
    renderBell()
    await userEvent.setup().click(bellButton())
    expect(screen.getByRole('button', { name: 'Clear all' }).disabled).toBe(true)
  })

  it('closing and opening the panel again resets the question', async () => {
    setHook({ count: 1, items: [ROW] })
    renderBell()
    const user = userEvent.setup()
    await user.click(bellButton())
    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    await user.keyboard('{Escape}')
    await user.click(bellButton())
    expect(screen.queryByText('Delete all?')).toBeNull()
    expect(screen.getByRole('button', { name: 'Clear all' })).toBeTruthy()
  })
})
