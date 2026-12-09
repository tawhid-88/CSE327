// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import NotificationBell from '../components/NotificationBell'
import useNotifications from '../useNotifications'

vi.mock('../useNotifications', () => ({ default: vi.fn() }))

const NOW = new Date().toISOString()
const unreadRow = (over = {}) => ({
  id: 1, title: 'Mid-term schedule', text: 'The exam routine is out.',
  link: '/calendar', source: 'calendar', is_read: false, created_at: NOW, ...over,
})
const readRow = (over = {}) => ({
  id: 2, title: 'New reply', text: '', link: '/lost-found',
  source: 'community', is_read: true, created_at: NOW, ...over,
})

function setHook(over = {}) {
  const state = {
    count: 0, items: [], loading: false, error: '',
    loadList: vi.fn(), markRead: vi.fn().mockResolvedValue(undefined),
    markAllRead: vi.fn().mockResolvedValue(undefined), ...over,
  }
  useNotifications.mockReturnValue(state)
  return state
}

function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>
}

function renderBell(props = {}) {
  return render(
    <MemoryRouter initialEntries={['/start']}>
      <Routes>
        <Route path="*" element={<><NotificationBell {...props} /><Where /></>} />
      </Routes>
    </MemoryRouter>,
  )
}

const bellButton = () => screen.getByRole('button', { name: /^Notifications/ })

describe('NotificationBell', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(cleanup)

  it('shows no badge when nothing is unread', () => {
    setHook({ count: 0 })
    const { container } = renderBell()
    expect(bellButton().getAttribute('aria-label')).toBe('Notifications')
    expect(container.querySelector('.nbell-badge')).toBeNull()
  })

  it('shows the unread number on the bell', () => {
    setHook({ count: 3 })
    const { container } = renderBell()
    expect(bellButton().getAttribute('aria-label')).toBe('Notifications, 3 unread')
    expect(container.querySelector('.nbell-badge').textContent).toBe('3')
  })

  it('caps the badge at 99+', () => {
    setHook({ count: 150 })
    const { container } = renderBell()
    expect(container.querySelector('.nbell-badge').textContent).toBe('99+')
  })

  it('opens the panel and loads the list on click', async () => {
    const state = setHook()
    renderBell()
    await userEvent.setup().click(bellButton())
    expect(state.loadList).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('shows a message when there are no notifications', async () => {
    setHook({ items: [] })
    renderBell()
    await userEvent.setup().click(bellButton())
    expect(screen.getByText('No notifications yet.')).toBeTruthy()
  })

  it('shows source label, title and text of each row', async () => {
    setHook({ count: 1, items: [unreadRow(), readRow()] })
    renderBell()
    await userEvent.setup().click(bellButton())
    expect(screen.getByText('Calendar & Events')).toBeTruthy()
    expect(screen.getByText('Mid-term schedule')).toBeTruthy()
    expect(screen.getByText('The exam routine is out.')).toBeTruthy()
    expect(screen.getByText('Community')).toBeTruthy()
  })

  it('clicking an unread row marks it read and opens its link', async () => {
    const state = setHook({ count: 1, items: [unreadRow()] })
    renderBell()
    const user = userEvent.setup()
    await user.click(bellButton())
    await user.click(screen.getByText('Mid-term schedule'))
    expect(state.markRead).toHaveBeenCalledWith(1)
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/calendar'))
  })

  it('clicking a read row opens its link without marking it read', async () => {
    const state = setHook({ items: [readRow()] })
    renderBell()
    const user = userEvent.setup()
    await user.click(bellButton())
    await user.click(screen.getByText('New reply'))
    expect(state.markRead).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/lost-found'))
  })

  it.each(['https://evil.example/x', '//evil.example/x', 'javascript:alert(1)'])(
    'ignores the link %s (only pages inside the website are opened)',
    async (bad) => {
      const state = setHook({ count: 1, items: [unreadRow({ link: bad })] })
      renderBell()
      const user = userEvent.setup()
      await user.click(bellButton())
      await user.click(screen.getByText('Mid-term schedule'))
      await waitFor(() => expect(state.markRead).toHaveBeenCalledWith(1))
      expect(screen.getByTestId('where').textContent).toBe('/start')
    },
  )

  it('Mark all read calls the hook', async () => {
    const state = setHook({ count: 2, items: [unreadRow()] })
    renderBell()
    const user = userEvent.setup()
    await user.click(bellButton())
    await user.click(screen.getByRole('button', { name: 'Mark all read' }))
    expect(state.markAllRead).toHaveBeenCalledTimes(1)
  })

  it('Mark all read is disabled when nothing is unread', async () => {
    setHook({ count: 0, items: [readRow()] })
    renderBell()
    await userEvent.setup().click(bellButton())
    expect(screen.getByRole('button', { name: 'Mark all read' }).disabled).toBe(true)
  })

  it('closes with Escape', async () => {
    setHook()
    renderBell()
    const user = userEvent.setup()
    await user.click(bellButton())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes when clicking outside', async () => {
    setHook()
    renderBell()
    const user = userEvent.setup()
    await user.click(bellButton())
    await user.click(screen.getByTestId('where'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows an error message from the hook', async () => {
    setHook({ error: 'Could not load notifications.' })
    renderBell()
    await userEvent.setup().click(bellButton())
    expect(screen.getByText('Could not load notifications.')).toBeTruthy()
  })

  it('the full variant shows a Notifications label', () => {
    setHook({ count: 2 })
    renderBell({ variant: 'full' })
    expect(screen.getByText('Notifications')).toBeTruthy()
    expect(bellButton().getAttribute('aria-label')).toBe('Notifications, 2 unread')
  })
})
