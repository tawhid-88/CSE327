// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import UserIdentity from '../components/UserIdentity'

describe('UserIdentity', () => {
  afterEach(cleanup)

  it('shows the name and the email', () => {
    render(<UserIdentity person={{ name: 'Sam Lee', username: 'sam', email: 'sam@x.edu' }} />)
    expect(screen.getByText('Sam Lee')).toBeTruthy()
    expect(screen.getByText('sam@x.edu')).toBeTruthy()
  })

  it('shows (no name) when the name is empty', () => {
    render(<UserIdentity person={{ name: '', username: 'sam', email: '' }} />)
    expect(screen.getByText('(no name)')).toBeTruthy()
  })

  it('shows no email line when there is no email', () => {
    const { container } = render(<UserIdentity person={{ name: 'Sam', username: 'sam', email: '' }} />)
    expect(container.querySelector('.useradmin-person-email')).toBeNull()
  })

  it('shows the first letter when there is no picture', () => {
    const { container } = render(<UserIdentity person={{ name: 'sam', username: 'sam', picture: null }} />)
    expect(container.querySelector('.useradmin-avatar-letter').textContent).toBe('S')
    expect(container.querySelector('img')).toBeNull()
  })

  it('shows the picture when there is one', () => {
    const { container } = render(
      <UserIdentity person={{ name: 'Sam', username: 'sam', picture: '/media/sam.png' }} />,
    )
    expect(container.querySelector('img').getAttribute('src')).toBe('/media/sam.png')
  })
})
