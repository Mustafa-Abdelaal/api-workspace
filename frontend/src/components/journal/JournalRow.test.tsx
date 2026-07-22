import { describe, expect, it, beforeEach, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useJournalStore, resetJournalStore } from '@/stores/journalStore'
import { RequestJournal } from './RequestJournal'
import type { JournalEntry } from '@/types/execution'

const ENDPOINT_ID = '01JRTEST000000ENDP0000001'

function makeEntry(overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: crypto.randomUUID(),
    endpointName: 'Login',
    endpointId: ENDPOINT_ID,
    method: 'POST',
    url: 'http://localhost:8000/api/auth/login',
    status: 200,
    durationMs: 55,
    timestamp: new Date('2025-01-01T12:00:00Z').toISOString(),
    request: {
      method: 'POST',
      url: 'http://localhost:8000/api/auth/login',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email":"a@b.com","password":"secret"}',
    },
    response: {
      status: 200,
      statusText: 'OK',
      headers: {},
      body: '{"token":"abc"}',
      durationMs: 55,
    },
    ...overrides,
  }
}

describe('JournalRow — Save as Example', () => {
  beforeEach(() => {
    resetJournalStore()
  })

  it('shows Save as Example button in expanded row when endpointId is provided', async () => {
    const user = userEvent.setup()
    useJournalStore.getState().addEntry(makeEntry())

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.getByTitle('Save as Example')).toBeInTheDocument()
  })

  it('does not show Save as Example button when endpointId is not provided', async () => {
    const user = userEvent.setup()
    useJournalStore.getState().addEntry(makeEntry())

    renderWithProviders(<RequestJournal standalone />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.queryByTitle('Save as Example')).not.toBeInTheDocument()
  })

  it('opens the Save as Example dialog when the button is clicked', async () => {
    const user = userEvent.setup()
    useJournalStore.getState().addEntry(makeEntry())

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)
    await user.click(screen.getByTitle('Save as Example'))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Example name')).toBeInTheDocument()
  })

  it('shows a Copy button in the Response section header of expanded row', async () => {
    const user = userEvent.setup()
    useJournalStore.getState().addEntry(makeEntry())

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.getByTitle('Copy response body')).toBeInTheDocument()
  })

  it('copies the response body to clipboard when Copy is clicked', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)

    const user = userEvent.setup()
    const entry = makeEntry()
    useJournalStore.getState().addEntry(entry)

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)

    await user.click(screen.getByTitle('Copy response body'))

    expect(writeText).toHaveBeenCalledWith(entry.response.body)

    writeText.mockRestore()
  })

  it('does not show Copy button when response body is empty', async () => {
    const user = userEvent.setup()
    useJournalStore.getState().addEntry(makeEntry({ response: { status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 10 } }))

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.queryByTitle('Copy response body')).not.toBeInTheDocument()
  })

  it('closes the dialog without saving when Cancel is clicked', async () => {
    const user = userEvent.setup()
    useJournalStore.getState().addEntry(makeEntry())

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)
    await user.click(screen.getByTitle('Save as Example'))

    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
