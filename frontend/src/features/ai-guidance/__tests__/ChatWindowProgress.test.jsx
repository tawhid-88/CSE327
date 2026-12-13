// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('../api')
import * as api from '../api'
import ChatWindow from '../components/ChatWindow'

const THINKING = 'AI Guidance is thinking...'
const STEP = 'Searching the phone directory...'

let finishSend

beforeEach(() => {
  vi.resetAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
  api.createChat.mockResolvedValue({ id: 9 })
  api.sendMessageStream.mockImplementation(
    (chatId, text, files, handlers) => new Promise((resolve) => {
      handlers?.onStart?.({
        chat: { id: 9, title: 'registrar ext' },
        user_message: { id: 1, role: 'user', text: 'registrar ext', attachments: [] },
      })
      finishSend = () => resolve({
        chat: { id: 9, title: 'registrar ext' },
        user_message: { id: 1, role: 'user', text: 'registrar ext', attachments: [] },
        reply: { id: 2, role: 'model', text: 'Ext 1161', attachments: [] },
        action: null,
      })
    }),
  )
})

afterEach(cleanup)

async function sendQuestion() {
  render(<ChatWindow chat={null} onChatUpdated={() => {}} />)
  await userEvent.type(screen.getByPlaceholderText('Ask AI Guidance anything...'), 'registrar ext')
  const buttons = screen.getAllByRole('button')
  await userEvent.click(buttons[buttons.length - 1])
}

describe('ChatWindow progress line', () => {
  it('shows the real step while the AI works, then removes it and stops asking', async () => {
    api.getProgress.mockResolvedValue(STEP)
    await sendQuestion()
    expect(await screen.findByText(THINKING)).toBeTruthy()
    expect(await screen.findByText(STEP, {}, { timeout: 3000 })).toBeTruthy()
    expect(api.getProgress).toHaveBeenCalledWith(9)
    expect(screen.queryByText(THINKING)).toBeNull()

    finishSend()
    expect(await screen.findByText('Ext 1161')).toBeTruthy()
    await waitFor(() => expect(screen.queryByText(STEP)).toBeNull())
    expect(screen.queryByText(THINKING)).toBeNull()

    const callsAfterAnswer = api.getProgress.mock.calls.length
    await new Promise((resolve) => setTimeout(resolve, 1300))
    expect(api.getProgress.mock.calls.length).toBe(callsAfterAnswer)
  })

  it('renders the answer even when the done event has no user_message', async () => {
    // Regression: the page used to append `data.user_message` unconditionally,
    // so a `done` payload without it put an undefined message into state and
    // blanked the whole page.
    api.getProgress.mockResolvedValue(null)
    api.sendMessageStream.mockImplementation(
      (chatId, text, files, handlers) => new Promise((resolve) => {
        handlers?.onStart?.({
          chat: { id: 9, title: 'registrar ext' },
          user_message: { id: 1, role: 'user', text: 'registrar ext', attachments: [] },
        })
        finishSend = () => resolve({
          chat: { id: 9, title: 'registrar ext' },
          reply: { id: 2, role: 'model', text: 'Ext 1161', attachments: [] },
          action: null,
        })
      }),
    )
    await sendQuestion()
    finishSend()
    expect(await screen.findByText('Ext 1161')).toBeTruthy()
    // the saved question is still on screen, exactly once
    expect(screen.getAllByText('registrar ext')).toHaveLength(1)
    expect(screen.getByPlaceholderText('Ask AI Guidance anything...')).toBeTruthy()
  })

  it('keeps the normal thinking line when the server has no step', async () => {
    api.getProgress.mockResolvedValue(null)
    await sendQuestion()
    expect(await screen.findByText(THINKING)).toBeTruthy()
    await waitFor(() => expect(api.getProgress).toHaveBeenCalled(), { timeout: 3000 })
    expect(screen.getByText(THINKING)).toBeTruthy()
    finishSend()
    expect(await screen.findByText('Ext 1161')).toBeTruthy()
  })
})
