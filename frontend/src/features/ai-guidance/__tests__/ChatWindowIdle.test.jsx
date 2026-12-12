// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

vi.mock('../api')
import ChatWindow from '../components/ChatWindow'

beforeEach(() => {
  vi.resetAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
})

afterEach(cleanup)

describe('ChatWindow progress line', () => {
  it('renders and shows no thinking line while idle', () => {
    render(<ChatWindow chat={null} onChatUpdated={() => {}} />)
    expect(screen.queryByText('AI Guidance is thinking...')).toBeNull()
  })
})
