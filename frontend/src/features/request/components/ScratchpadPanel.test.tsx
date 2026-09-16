import { beforeEach, describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore } from '@/lib/store'
import { resetExecutionStore } from '@/stores/executionStore'
import { useJournalStore, resetJournalStore } from '@/stores/journalStore'
import { ScratchpadPanel } from './ScratchpadPanel'
import type { JournalEntry } from '@/types/execution'

const entry: JournalEntry = {
  id: 'journal-1',
  endpointName: null,
  endpointId: null,
  method: 'GET',
  url: 'https://example.com/ping',
  status: 200,
  durationMs: 42,
  timestamp: new Date().toISOString(),
  request: { method: 'GET', url: 'https://example.com/ping', headers: { Accept: 'application/json' }, body: null },
  response: { status: 200, statusText: 'OK', headers: {}, body: '{"ok":true}', durationMs: 42 },
}

describe('ScratchpadPanel — local request journal', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
    resetJournalStore()
  })

  it('shows the empty-history state when no ad-hoc requests have been made yet', async () => {
    renderWithProviders(<ScratchpadPanel />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Toggle history' }))
    expect(screen.getByText('No requests yet.')).toBeInTheDocument()
  })

  it('surfaces a locally-journaled request once one exists', async () => {
    useJournalStore.getState().addEntry(entry)
    renderWithProviders(<ScratchpadPanel />)

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Toggle history' }))

    expect(screen.getByText('https://example.com/ping')).toBeInTheDocument()
  })

  it('loads a journaled entry back into the draft via "Load into Run"', async () => {
    useJournalStore.getState().addEntry(entry)
    renderWithProviders(<ScratchpadPanel />)

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Toggle history' }))
    await user.click(screen.getByText('https://example.com/ping')) // expands the row
    await user.click(screen.getByText('Load into Run'))

    expect(screen.getByDisplayValue('https://example.com/ping')).toBeInTheDocument()
  })
})
