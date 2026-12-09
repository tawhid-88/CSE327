// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import UserRowActions from '../components/UserRowActions'

const student = { id: 7, name: 'Sam', username: 'sam', is_admin: false, is_active: true }
const me = { id: 1, username: 'boss' }

function show(person = student, currentUser = me) {
  const onSetActive = vi.fn().mockResolvedValue(undefined)
  const onDelete = vi.fn().mockResolvedValue(undefined)
  const view = render(
    <UserRowActions person={person} currentUser={currentUser} onSetActive={onSetActive} onDelete={onDelete} />,
  )
  return { onSetActive, onDelete, view }
}

describe('UserRowActions', () => {
  afterEach(cleanup)

  it('shows Turn off and Delete for a student', () => {
    show()
    expect(screen.getByRole('button', { name: 'Turn off' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy()
  })

  it('shows Turn on for a user who is turned off', () => {
    show({ ...student, is_active: false })
    expect(screen.getByRole('button', { name: 'Turn on' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Turn off' })).toBeNull()
  })

  it('shows nothing for an admin row', () => {
    const { view } = show({ ...student, is_admin: true })
    expect(view.container.innerHTML).toBe('')
  })

  it('shows nothing for your own row (same id)', () => {
    const { view } = show({ ...student, id: 1 }, me)
    expect(view.container.innerHTML).toBe('')
  })

  it('shows nothing for your own row (same username, no id)', () => {
    const { view } = show({ ...student, id: 99, username: 'boss' }, { username: 'boss' })
    expect(view.container.innerHTML).toBe('')
  })

  it('Turn off calls onSetActive with false', async () => {
    const { onSetActive } = show()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Turn off' }))
    expect(onSetActive).toHaveBeenCalledWith(student, false)
  })

  it('Turn on calls onSetActive with true', async () => {
    const off = { ...student, is_active: false }
    const { onSetActive } = show(off)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Turn on' }))
    expect(onSetActive).toHaveBeenCalledWith(off, true)
  })

  it('Delete asks first and does not delete yet', async () => {
    const { onDelete } = show()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByText('Delete this account? This cannot be undone.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Yes, delete' })).toBeTruthy()
    expect(onDelete).not.toHaveBeenCalled()
  })

  it('Keep cancels without deleting', async () => {
    const { onDelete } = show()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    expect(screen.queryByText('Delete this account? This cannot be undone.')).toBeNull()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy()
    expect(onDelete).not.toHaveBeenCalled()
  })

  it('Yes, delete calls onDelete', async () => {
    const { onDelete } = show()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(onDelete).toHaveBeenCalledWith(student)
  })
})
