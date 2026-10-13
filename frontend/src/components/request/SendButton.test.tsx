import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { isMacPlatform } from '@/lib/platform'
import { SendButton } from './SendButton'

vi.mock('@/lib/platform', () => ({ isMacPlatform: vi.fn(() => false) }))

describe('SendButton', () => {
  // ── Label ─────────────────────────────────────────────────────────────────

  it('shows "Send" label when not loading', () => {
    renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} />)
    expect(screen.getByRole('button', { name: 'Send request' })).toHaveTextContent('Send')
  })

  it('shows "Sending…" label while loading', () => {
    renderWithProviders(<SendButton onSend={vi.fn()} isLoading={true} />)
    expect(screen.getByRole('button', { name: 'Sending request' })).toHaveTextContent('Sending…')
  })

  // ── Shortcut hint ───────────────────────────────────────────────────────────

  describe('shortcut hint', () => {
    afterEach(() => {
      vi.mocked(isMacPlatform).mockReturnValue(false)
    })

    it('names Ctrl+Enter off a Mac', () => {
      renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} />)
      expect(screen.getByRole('button', { name: 'Send request' })).toHaveAttribute('title', 'Send (Ctrl+↵)')
    })

    it('names ⌘Enter on a Mac', () => {
      vi.mocked(isMacPlatform).mockReturnValue(true)
      renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} />)
      expect(screen.getByRole('button', { name: 'Send request' })).toHaveAttribute('title', 'Send (⌘↵)')
    })
  })

  // ── Disabled state ────────────────────────────────────────────────────────

  it('is enabled when isLoading is false', () => {
    renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} />)
    expect(screen.getByRole('button', { name: 'Send request' })).not.toBeDisabled()
  })

  it('is disabled while isLoading is true', () => {
    renderWithProviders(<SendButton onSend={vi.fn()} isLoading={true} />)
    expect(screen.getByRole('button', { name: 'Sending request' })).toBeDisabled()
  })

  // ── Stop ──────────────────────────────────────────────────────────────────

  it('turns into an enabled Stop button while loading when onCancel is given', async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()
    renderWithProviders(<SendButton onSend={vi.fn()} isLoading={true} onCancel={onCancel} />)

    const stop = screen.getByRole('button', { name: 'Stop request' })
    expect(stop).not.toBeDisabled()
    await user.click(stop)
    expect(onCancel).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: 'Sending request' })).not.toBeInTheDocument()
  })

  it('stays a Send button when not loading, even with onCancel', () => {
    renderWithProviders(<SendButton onSend={vi.fn()} isLoading={false} onCancel={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Send request' })).toBeInTheDocument()
  })

  // ── Click behaviour ───────────────────────────────────────────────────────

  it('calls onSend when clicked while not loading', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn()
    renderWithProviders(<SendButton onSend={onSend} isLoading={false} />)

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    expect(onSend).toHaveBeenCalledOnce()
  })

  it('does not call onSend when clicked while loading (button disabled)', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn()
    renderWithProviders(<SendButton onSend={onSend} isLoading={true} />)

    await user.click(screen.getByRole('button', { name: 'Sending request' }))

    expect(onSend).not.toHaveBeenCalled()
  })
})
