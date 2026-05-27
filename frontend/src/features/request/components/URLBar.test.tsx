import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore } from '@/lib/store'
import { URLBar } from './URLBar'

const TAB_ID = 'url-bar-test-tab'

function seedDraft(url = 'https://api.example.com/test') {
  useUIStore.setState({
    requestDrafts: {
      [TAB_ID]: { method: 'GET', url, headers: [], body: '' },
    },
  })
}

function renderBar(isLoading = false, onSend = vi.fn()) {
  return { onSend, ...renderWithProviders(<URLBar tabId={TAB_ID} onSend={onSend} isLoading={isLoading} />) }
}

describe('URLBar', () => {
  beforeEach(() => {
    useUIStore.setState({ requestDrafts: {}, responseResults: {} })
  })

  // ── Display ────────────────────────────────────────────────────────────────

  it('shows the draft URL in the input', () => {
    seedDraft('https://my-api.io/items')
    renderBar()
    expect(screen.getByRole('textbox', { name: 'Request URL' })).toHaveValue('https://my-api.io/items')
  })

  it('shows an empty input when no draft exists', () => {
    // No draft seeded
    renderBar()
    expect(screen.getByRole('textbox', { name: 'Request URL' })).toHaveValue('')
  })

  // ── Interaction — typing ───────────────────────────────────────────────────

  it('calls setDraftUrl as the user types', async () => {
    const user = userEvent.setup()
    seedDraft('')
    renderBar()

    await user.type(screen.getByRole('textbox', { name: 'Request URL' }), 'https://new.com')

    expect(useUIStore.getState().requestDrafts[TAB_ID].url).toBe('https://new.com')
  })

  it('clears the URL in the store when the input is cleared', async () => {
    const user = userEvent.setup()
    seedDraft('https://old.com')
    renderBar()

    await user.clear(screen.getByRole('textbox', { name: 'Request URL' }))

    expect(useUIStore.getState().requestDrafts[TAB_ID].url).toBe('')
  })

  // ── Send button ────────────────────────────────────────────────────────────

  it('renders a Send button when not loading', () => {
    seedDraft()
    renderBar(false)
    const btn = screen.getByRole('button', { name: 'Send request' })
    expect(btn).toBeEnabled()
    expect(btn).toHaveTextContent('Send')
  })

  it('disables the Send button while isLoading is true', () => {
    seedDraft()
    renderBar(true)
    expect(screen.getByRole('button', { name: 'Sending request' })).toBeDisabled()
  })

  it('shows "Sending…" label on the button while loading', () => {
    seedDraft()
    renderBar(true)
    expect(screen.getByRole('button')).toHaveTextContent('Sending…')
  })

  it('calls onSend when the Send button is clicked', async () => {
    const user = userEvent.setup()
    seedDraft()
    const { onSend } = renderBar(false)

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    expect(onSend).toHaveBeenCalledOnce()
  })

  it('does not call onSend when the button is disabled (loading)', async () => {
    const user = userEvent.setup()
    seedDraft()
    const { onSend } = renderBar(true)

    // disabled button — userEvent skips the click, no call expected
    await user.click(screen.getByRole('button'))
    expect(onSend).not.toHaveBeenCalled()
  })
})
