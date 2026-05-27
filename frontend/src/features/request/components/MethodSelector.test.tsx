import { beforeEach, describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore } from '@/lib/store'
import { MethodSelector } from './MethodSelector'

const TAB_ID = 'method-selector-test-tab'

function renderSelector() {
  return renderWithProviders(<MethodSelector tabId={TAB_ID} />)
}

function seedDraft(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET') {
  useUIStore.setState({
    requestDrafts: {
      [TAB_ID]: { method, url: '/test', headers: [], body: '' },
    },
  })
}

describe('MethodSelector', () => {
  beforeEach(() => {
    useUIStore.setState({ requestDrafts: {}, responseResults: {} })
  })

  // ── Display ────────────────────────────────────────────────────────────────

  it('shows GET when the draft method is GET', () => {
    seedDraft('GET')
    renderSelector()
    // The SelectTrigger renders as a combobox and shows the current value
    expect(screen.getByRole('combobox', { name: 'HTTP method' })).toHaveTextContent('GET')
  })

  it('shows POST when the draft method is POST', () => {
    seedDraft('POST')
    renderSelector()
    expect(screen.getByRole('combobox', { name: 'HTTP method' })).toHaveTextContent('POST')
  })

  it('shows DELETE when the draft method is DELETE', () => {
    seedDraft('DELETE')
    renderSelector()
    expect(screen.getByRole('combobox', { name: 'HTTP method' })).toHaveTextContent('DELETE')
  })

  it('falls back to GET when no draft exists for the tabId', () => {
    // No draft seeded
    renderSelector()
    expect(screen.getByRole('combobox', { name: 'HTTP method' })).toHaveTextContent('GET')
  })

  // ── Interaction ────────────────────────────────────────────────────────────

  it('calls setDraftMethod when a different method is selected', async () => {
    const user = userEvent.setup()
    seedDraft('GET')
    renderSelector()

    // Open the dropdown
    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))

    // Select POST from the open list
    const postOption = await screen.findByRole('option', { name: 'POST' })
    await user.click(postOption)

    expect(useUIStore.getState().requestDrafts[TAB_ID].method).toBe('POST')
  })

  it('updates the displayed value in the trigger after selecting a new method', async () => {
    const user = userEvent.setup()
    seedDraft('GET')
    renderSelector()

    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    const deleteOption = await screen.findByRole('option', { name: 'DELETE' })
    await user.click(deleteOption)

    expect(screen.getByRole('combobox', { name: 'HTTP method' })).toHaveTextContent('DELETE')
  })
})
