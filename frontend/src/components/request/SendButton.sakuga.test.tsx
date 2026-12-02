import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { playEffect } from '@/lib/sakuga'
import { SendButton } from './SendButton'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

describe('SendButton anime effects', () => {
  beforeEach(() => {
    vi.mocked(playEffect).mockClear()
  })

  it('asks for send-hover when the pointer enters Send', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} />)
    const send = screen.getByRole('button', { name: 'Send request' })
    await user.hover(send)
    expect(playEffect).toHaveBeenCalledWith(send, 'send-hover')
  })

  it('asks for send-press when Send is pressed down', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} />)
    const send = screen.getByRole('button', { name: 'Send request' })
    await user.pointer({ keys: '[MouseLeft>]', target: send })
    expect(playEffect).toHaveBeenCalledWith(send, 'send-press')
  })

  it('plays neither effect while a request is in flight (Stop shows instead)', async () => {
    const user = userEvent.setup()
    renderWithProviders(<SendButton onSend={vi.fn()} isLoading={true} onCancel={vi.fn()} />)
    await user.hover(screen.getByRole('button', { name: 'Stop request' }))
    expect(playEffect).not.toHaveBeenCalledWith(expect.anything(), 'send-hover')
  })
})
