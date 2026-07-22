import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useJournalStore, resetJournalStore } from '@/stores/journalStore'
import { RequestJournal } from './RequestJournal'
import type { JournalEntry } from '@/types/execution'

function makeEntry(overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: crypto.randomUUID(),
    endpointName: 'List Users',
    endpointId: null,
    method: 'GET',
    url: 'https://api.example.com/users',
    status: 200,
    durationMs: 80,
    timestamp: new Date('2025-01-01T12:00:00Z').toISOString(),
    request: { method: 'GET', url: 'https://api.example.com/users', headers: {}, body: null },
    response: { status: 200, statusText: 'OK', headers: {}, body: '{"data":[]}', durationMs: 80 },
    ...overrides,
  }
}

function render(defaultOpen = false) {
  return renderWithProviders(<RequestJournal defaultOpen={defaultOpen} />)
}

describe('RequestJournal', () => {
  beforeEach(() => {
    resetJournalStore()
  })

  // ── Collapsed state (default) ──────────────────────────────────────────────

  it('renders collapsed by default', () => {
    render()
    expect(screen.queryByText('No requests yet.')).not.toBeInTheDocument()
  })

  it('shows the History toggle button', () => {
    render()
    expect(screen.getByRole('button', { name: 'Toggle history' })).toBeInTheDocument()
  })

  // ── Open / close toggle ───────────────────────────────────────────────────

  it('expands to show the empty state when toggled open with no entries', async () => {
    const user = userEvent.setup()
    render()

    await user.click(screen.getByRole('button', { name: 'Toggle history' }))

    expect(screen.getByText('No requests yet.')).toBeInTheDocument()
  })

  it('collapses again when toggled a second time', async () => {
    const user = userEvent.setup()
    render()

    await user.click(screen.getByRole('button', { name: 'Toggle history' }))
    expect(screen.getByText('No requests yet.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Toggle history' }))
    expect(screen.queryByText('No requests yet.')).not.toBeInTheDocument()
  })

  it('renders open when defaultOpen=true', () => {
    render(true)
    expect(screen.getByText('No requests yet.')).toBeInTheDocument()
  })

  // ── Entry rows ────────────────────────────────────────────────────────────

  it('displays entry method, status, URL, and latency in the row', async () => {
    useJournalStore.getState().addEntry(makeEntry())
    const user = userEvent.setup()
    render()

    await user.click(screen.getByRole('button', { name: 'Toggle history' }))

    expect(screen.getByText('GET')).toBeInTheDocument()
    expect(screen.getByText('200')).toBeInTheDocument()
    expect(screen.getByText('https://api.example.com/users')).toBeInTheDocument()
    expect(screen.getByText('80ms')).toBeInTheDocument()
  })

  it('shows the entry count in the header when entries exist', async () => {
    useJournalStore.getState().addEntry(makeEntry())
    useJournalStore.getState().addEntry(makeEntry())
    render()
    expect(screen.getByText('(2)')).toBeInTheDocument()
  })

  // ── Expand entry snapshot ─────────────────────────────────────────────────

  it('expands a row to show request and response snapshot on click', async () => {
    const user = userEvent.setup()
    useJournalStore.getState().addEntry(makeEntry({
      request: { method: 'GET', url: 'https://api.example.com/users', headers: {}, body: null },
      response: { status: 200, statusText: 'OK', headers: {}, body: '{"data":[]}', durationMs: 80 },
    }))
    render(true)

    // Click the row button to expand
    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.getByText('Request')).toBeInTheDocument()
    expect(screen.getByText('Response')).toBeInTheDocument()
    expect(screen.getByText('{"data":[]}')).toBeInTheDocument()
  })

  // ── Clear button ──────────────────────────────────────────────────────────

  it('shows the Clear button only when open and entries exist', () => {
    useJournalStore.getState().addEntry(makeEntry())
    render(true)
    expect(screen.getByRole('button', { name: 'Clear history' })).toBeInTheDocument()
  })

  it('does not show Clear button when collapsed', () => {
    useJournalStore.getState().addEntry(makeEntry())
    render(false)
    expect(screen.queryByRole('button', { name: 'Clear history' })).not.toBeInTheDocument()
  })

  it('clicking Clear empties the journal', async () => {
    const user = userEvent.setup()
    useJournalStore.getState().addEntry(makeEntry())
    render(true)

    await user.click(screen.getByRole('button', { name: 'Clear history' }))

    expect(useJournalStore.getState().entries).toHaveLength(0)
    expect(screen.getByText('No requests yet.')).toBeInTheDocument()
  })

  // ── Load into Run ─────────────────────────────────────────────────────────

  it('shows Load into Run button in standalone mode when onLoadIntoRun is provided and row is expanded', async () => {
    const user = userEvent.setup()
    const entry = makeEntry({ url: 'https://api.example.com/users' })
    useJournalStore.getState().addEntry(entry)

    renderWithProviders(<RequestJournal standalone onLoadIntoRun={vi.fn()} />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.getByTitle('Load into Run tab')).toBeInTheDocument()
  })

  it('calls onLoadIntoRun with the entry when Load into Run is clicked', async () => {
    const user = userEvent.setup()
    const onLoadIntoRun = vi.fn()
    const entry = makeEntry({ url: 'https://api.example.com/users' })
    useJournalStore.getState().addEntry(entry)

    renderWithProviders(<RequestJournal standalone onLoadIntoRun={onLoadIntoRun} />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)
    await user.click(screen.getByTitle('Load into Run tab'))

    expect(onLoadIntoRun).toHaveBeenCalledOnce()
    expect(onLoadIntoRun).toHaveBeenCalledWith(expect.objectContaining({ id: entry.id }))
  })

  it('does not show Load into Run button when onLoadIntoRun is not provided', async () => {
    const user = userEvent.setup()
    useJournalStore.getState().addEntry(makeEntry())

    renderWithProviders(<RequestJournal standalone />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.queryByTitle('Load into Run tab')).not.toBeInTheDocument()
  })

  // ── Live reactivity ───────────────────────────────────────────────────────

  it('renders new entries reactively when added to the store', async () => {
    render(true)
    expect(screen.getByText('No requests yet.')).toBeInTheDocument()

    useJournalStore.getState().addEntry(makeEntry({ url: 'https://api.example.com/new' }))

    expect(await screen.findByText('https://api.example.com/new')).toBeInTheDocument()
    expect(screen.queryByText('No requests yet.')).not.toBeInTheDocument()
  })
})

// ── Clear button visibility guard ──────────────────────────────────────────────

describe('RequestJournal — Clear button guard', () => {
  beforeEach(() => {
    resetJournalStore()
  })

  it('does not show Clear when open but entries list is empty', () => {
    render(true)
    expect(screen.queryByRole('button', { name: 'Clear history' })).not.toBeInTheDocument()
  })
})

// ── Per-endpoint filtering (Finding 2.2) ────────────────────────────────────────

describe('RequestJournal — endpoint scoping', () => {
  const ENDPOINT_A = '01JRTEST000000ENDPOINT0A'
  const ENDPOINT_B = '01JRTEST000000ENDPOINT0B'

  beforeEach(() => {
    resetJournalStore()
  })

  it('only shows entries matching the given endpointId', () => {
    useJournalStore.getState().addEntry(makeEntry({ url: 'https://api.example.com/a', endpointId: ENDPOINT_A }))
    useJournalStore.getState().addEntry(makeEntry({ url: 'https://api.example.com/b', endpointId: ENDPOINT_B }))

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_A} />)

    expect(screen.getByText('https://api.example.com/a')).toBeInTheDocument()
    expect(screen.queryByText('https://api.example.com/b')).not.toBeInTheDocument()
  })

  it('shows all entries (unfiltered) when no endpointId is given', () => {
    useJournalStore.getState().addEntry(makeEntry({ url: 'https://api.example.com/a', endpointId: ENDPOINT_A }))
    useJournalStore.getState().addEntry(makeEntry({ url: 'https://api.example.com/b', endpointId: ENDPOINT_B }))

    renderWithProviders(<RequestJournal standalone />)

    expect(screen.getByText('https://api.example.com/a')).toBeInTheDocument()
    expect(screen.getByText('https://api.example.com/b')).toBeInTheDocument()
  })

  it('labels the header "Requests" (not "All Requests") when scoped to an endpoint', () => {
    useJournalStore.getState().addEntry(makeEntry({ endpointId: ENDPOINT_A }))
    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_A} />)

    expect(screen.getByText('Requests')).toBeInTheDocument()
    expect(screen.queryByText('All Requests')).not.toBeInTheDocument()
  })

  it('keeps the "All Requests" label when unscoped', () => {
    useJournalStore.getState().addEntry(makeEntry())
    renderWithProviders(<RequestJournal standalone />)

    expect(screen.getByText('All Requests')).toBeInTheDocument()
  })

  it('shows an endpoint-specific empty state when scoped and no entries match', () => {
    useJournalStore.getState().addEntry(makeEntry({ endpointId: ENDPOINT_B }))
    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_A} />)

    expect(screen.getByText('No requests recorded yet for this endpoint. Send a request to see it here.')).toBeInTheDocument()
  })

  it('clicking Clear in a scoped view only removes that endpoint\'s entries, leaving others intact', async () => {
    const user = userEvent.setup()
    useJournalStore.getState().addEntry(makeEntry({ url: 'https://api.example.com/a', endpointId: ENDPOINT_A }))
    useJournalStore.getState().addEntry(makeEntry({ url: 'https://api.example.com/b', endpointId: ENDPOINT_B }))

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_A} />)
    await user.click(screen.getByRole('button', { name: 'Clear history' }))

    const { entries } = useJournalStore.getState()
    expect(entries).toHaveLength(1)
    expect(entries[0].endpointId).toBe(ENDPOINT_B)
  })
})
