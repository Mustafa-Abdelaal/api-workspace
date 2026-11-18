import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useJournalStore, resetJournalStore } from '@/stores/journalStore'
import { useAuthStore } from '@/lib/authStore'
import { mockUser } from '@/test/handlers'
import { RequestJournal } from './RequestJournal'
import type { JournalEntry } from '@/types/execution'

const API = 'http://localhost:8000/api'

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
    // Opens in the readable view — the tree, not labelled rows…
    expect(screen.getByText((_, el) => el?.textContent === '"data":')).toBeInTheDocument()
    // …with the exact JSON one toggle away.
    await user.click(within(screen.getByRole('tablist', { name: 'Response body view' })).getByRole('tab', { name: 'JSON' }))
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

  it('clicking Clear asks for confirmation before emptying the journal', async () => {
    const user = userEvent.setup()
    useJournalStore.getState().addEntry(makeEntry())
    render(true)

    await user.click(screen.getByRole('button', { name: 'Clear history' }))
    expect(useJournalStore.getState().entries).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Clear' }))

    expect(useJournalStore.getState().entries).toHaveLength(0)
    expect(screen.getByText('No requests yet.')).toBeInTheDocument()
  })

  it('does not clear the journal when the confirmation is cancelled', async () => {
    const user = userEvent.setup()
    useJournalStore.getState().addEntry(makeEntry())
    render(true)

    await user.click(screen.getByRole('button', { name: 'Clear history' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(useJournalStore.getState().entries).toHaveLength(1)
  })

  // ── Load into Run ─────────────────────────────────────────────────────────

  it('shows Load into Run button in standalone mode when onLoadIntoRun is provided and row is expanded', async () => {
    const user = userEvent.setup()
    const entry = makeEntry({ url: 'https://api.example.com/users' })
    useJournalStore.getState().addEntry(entry)

    renderWithProviders(<RequestJournal standalone onLoadIntoRun={vi.fn()} />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.getByTitle("Copy this request's values into the endpoint's Run tab, replacing what is there")).toBeInTheDocument()
  })

  it('calls onLoadIntoRun with the entry when Load into Run is clicked', async () => {
    const user = userEvent.setup()
    const onLoadIntoRun = vi.fn()
    const entry = makeEntry({ url: 'https://api.example.com/users' })
    useJournalStore.getState().addEntry(entry)

    renderWithProviders(<RequestJournal standalone onLoadIntoRun={onLoadIntoRun} />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)
    await user.click(screen.getByTitle("Copy this request's values into the endpoint's Run tab, replacing what is there"))

    expect(onLoadIntoRun).toHaveBeenCalledOnce()
    expect(onLoadIntoRun).toHaveBeenCalledWith(expect.objectContaining({ id: entry.id }))
  })

  it('does not show Load into Run button when onLoadIntoRun is not provided', async () => {
    const user = userEvent.setup()
    useJournalStore.getState().addEntry(makeEntry())

    renderWithProviders(<RequestJournal standalone />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.queryByTitle("Copy this request's values into the endpoint's Run tab, replacing what is there")).not.toBeInTheDocument()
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
// Endpoint-scoped views (Phase 6.2 P1-9) read from the server-persisted, per-endpoint
// history API rather than the client-only journalStore — mocked at the network layer.

function makeServerEntry(overrides: Partial<{
  id: string
  endpoint_id: string
  url: string
  sent_by: string | null
  sent_by_name: string | null
}> = {}) {
  return {
    id: crypto.randomUUID(),
    endpoint_id: ENDPOINT_A,
    kind: 'request',
    method: 'GET',
    url: 'https://api.example.com/a',
    request_headers: null,
    request_body: null,
    response_status_code: 200,
    response_headers: null,
    response_body: '{"data":[]}',
    duration_ms: 80,
    created_at: '2025-01-01T12:00:00.000000Z',
    ...overrides,
  }
}

const ENDPOINT_A = '01JRTEST000000ENDPOINT0A'

describe('RequestJournal — endpoint scoping', () => {
  beforeEach(() => {
    resetJournalStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('fetches and renders history scoped to the given endpointId', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, ({ params }) => {
        expect(params.endpointId).toBe(ENDPOINT_A)
        return HttpResponse.json({ data: [makeServerEntry({ url: 'https://api.example.com/a' })] })
      }),
    )

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_A} />)

    expect(await screen.findByText('https://api.example.com/a')).toBeInTheDocument()
  })

  it('names the count and says the whole project loses an endpoint\'s history when clearing it', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({ data: [makeServerEntry({ url: 'https://api.example.com/a' }), makeServerEntry({ url: 'https://api.example.com/b' })] })),
    )
    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_A} />)
    await screen.findByText('https://api.example.com/a')

    await user.click(screen.getByRole('button', { name: 'Clear history' }))

    expect(screen.getByText('Delete all 2 recorded requests for this endpoint? Everyone on the project loses them, and this cannot be undone.')).toBeInTheDocument()
  })

  it('says a local journal clear only affects this browser', async () => {
    const user = userEvent.setup()
    useJournalStore.getState().addEntry(makeEntry())
    render(true)

    await user.click(screen.getByRole('button', { name: 'Clear history' }))

    expect(screen.getByText("Clear all 1 requests from this browser's journal? This cannot be undone.")).toBeInTheDocument()
  })

  it('shows local journal entries (unfiltered) when no endpointId is given', () => {
    useJournalStore.getState().addEntry(makeEntry({ url: 'https://api.example.com/a', endpointId: null }))
    useJournalStore.getState().addEntry(makeEntry({ url: 'https://api.example.com/b', endpointId: null }))

    renderWithProviders(<RequestJournal standalone />)

    expect(screen.getByText('https://api.example.com/a')).toBeInTheDocument()
    expect(screen.getByText('https://api.example.com/b')).toBeInTheDocument()
  })

  it('labels the header "Requests" (not "All Requests") when scoped to an endpoint', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () => HttpResponse.json({ data: [] })),
    )
    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_A} />)

    expect(screen.getByText('Requests')).toBeInTheDocument()
    expect(screen.queryByText('All Requests')).not.toBeInTheDocument()
  })

  it('keeps the "All Requests" label when unscoped', () => {
    useJournalStore.getState().addEntry(makeEntry())
    renderWithProviders(<RequestJournal standalone />)

    expect(screen.getByText('All Requests')).toBeInTheDocument()
  })

  it('shows an endpoint-specific empty state when scoped and no entries match', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () => HttpResponse.json({ data: [] })),
    )
    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_A} />)

    expect(await screen.findByText('No requests yet')).toBeInTheDocument()
    expect(screen.getByText('No requests yet')).toHaveAttribute('title', 'Send a request to this endpoint to see it recorded here.')
  })

  it('clicking Clear in a scoped view calls the per-endpoint delete route and empties the list', async () => {
    const user = userEvent.setup()
    let cleared = false
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({ data: cleared ? [] : [makeServerEntry({ url: 'https://api.example.com/a' })] }),
      ),
      http.delete(`${API}/endpoints/:endpointId/history`, ({ params }) => {
        expect(params.endpointId).toBe(ENDPOINT_A)
        cleared = true
        return new HttpResponse(null, { status: 204 })
      }),
    )

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_A} />)
    await screen.findByText('https://api.example.com/a')

    await user.click(screen.getByRole('button', { name: 'Clear history' }))
    await user.click(screen.getByRole('button', { name: 'Clear' }))

    await waitFor(() => {
      expect(screen.getByText('No requests yet')).toBeInTheDocument()
    })
    expect(screen.getByText('No requests yet')).toHaveAttribute('title', 'Send a request to this endpoint to see it recorded here.')
  })

  // ── Sender and the Mine / Everyone filter (UX-history-no-sender) ──────────

  describe('sender', () => {
    const MATE = '01JRTEST000000USER00000002'

    beforeEach(() => {
      resetJournalStore()
    })

    function mockHistory(rows: ReturnType<typeof makeServerEntry>[]) {
      server.use(http.get(`${API}/endpoints/:endpointId/history`, () => HttpResponse.json({ data: rows })))
    }

    beforeEach(() => {
      useAuthStore.setState({ token: 'valid-token', user: mockUser })
    })

    it('names each sender, "You" for the signed-in member, and filters to Mine', async () => {
      const user = userEvent.setup()
      mockHistory([
        makeServerEntry({ url: 'https://api.example.com/mine', sent_by: mockUser.id, sent_by_name: mockUser.name }),
        makeServerEntry({ url: 'https://api.example.com/theirs', sent_by: MATE, sent_by_name: 'Sam Mate' }),
        makeServerEntry({ url: 'https://api.example.com/old' }),
      ])
      renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_A} />)

      expect(await screen.findByText('Sam Mate')).toBeInTheDocument()
      expect(screen.getByText('You')).toBeInTheDocument()
      // Everyone is the default: all three rows, the old one with no name.
      expect(screen.getByText('https://api.example.com/old')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Everyone' })).toHaveAttribute('aria-pressed', 'true')

      expect(screen.getByText('(3)')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Mine' }))
      expect(screen.getByText('(1 of 3)')).toBeInTheDocument()
      expect(screen.getByText('https://api.example.com/mine')).toBeInTheDocument()
      expect(screen.queryByText('https://api.example.com/theirs')).not.toBeInTheDocument()
      expect(screen.queryByText('https://api.example.com/old')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Everyone' }))
      expect(screen.getByText('https://api.example.com/theirs')).toBeInTheDocument()
    })

    it('says so when Mine leaves nothing', async () => {
      const user = userEvent.setup()
      mockHistory([makeServerEntry({ url: 'https://api.example.com/a', sent_by: MATE, sent_by_name: 'Sam Mate' })])
      renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_A} />)

      await user.click(await screen.findByRole('button', { name: 'Mine' }))

      expect(screen.getByText(/None of these were sent by you/)).toBeInTheDocument()
      // Everyone in the message is a button that switches back.
      await user.click(screen.getAllByRole('button', { name: 'Everyone' }).find((b) => b.className.includes('underline'))!)
      expect(screen.getByText('https://api.example.com/a')).toBeInTheDocument()
    })

    it('keeps the choice in the store, so it survives a remount (Load into Run, view switch)', async () => {
      const user = userEvent.setup()
      mockHistory([
        makeServerEntry({ url: 'https://api.example.com/mine', sent_by: mockUser.id, sent_by_name: mockUser.name }),
        makeServerEntry({ url: 'https://api.example.com/theirs', sent_by: MATE, sent_by_name: 'Sam Mate' }),
      ])
      const first = renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_A} />)
      await user.click(await screen.findByRole('button', { name: 'Mine' }))
      expect(useJournalStore.getState().historySenderView).toBe('mine')
      first.unmount()

      renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_A} />)

      expect(await screen.findByText('https://api.example.com/mine')).toBeInTheDocument()
      expect(screen.queryByText('https://api.example.com/theirs')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Mine' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('shows no filter and no names when only you (or nobody recorded) sent to the endpoint', async () => {
      mockHistory([
        makeServerEntry({ url: 'https://api.example.com/mine', sent_by: mockUser.id, sent_by_name: mockUser.name }),
        makeServerEntry({ url: 'https://api.example.com/old' }),
      ])
      renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_A} />)

      expect(await screen.findByText('https://api.example.com/mine')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Mine' })).not.toBeInTheDocument()
      expect(screen.queryByText('You')).not.toBeInTheDocument()
    })
  })
})

describe('RequestJournal — fill behaviour', () => {
  beforeEach(() => {
    resetJournalStore()
  })

  it('shows the response as a tree and collapses the request in standalone mode', async () => {
    useJournalStore.getState().addEntry(makeEntry({
      request: { method: 'GET', url: 'https://api.example.com/users', headers: { 'Content-Type': 'application/json' }, body: null },
      response: { status: 200, statusText: 'OK', headers: {}, body: '{"data":[]}', durationMs: 80 },
    }))
    const user = userEvent.setup()
    renderWithProviders(<RequestJournal standalone />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.getByLabelText('Response tree')).toBeInTheDocument()
    expect(screen.queryByText('Content-Type')).not.toBeInTheDocument()
  })

  it('keeps the request open in the non-standalone list', async () => {
    useJournalStore.getState().addEntry(makeEntry({
      request: { method: 'GET', url: 'https://api.example.com/users', headers: { 'Content-Type': 'application/json' }, body: null },
      response: { status: 200, statusText: 'OK', headers: {}, body: '{"data":[]}', durationMs: 80 },
    }))
    const user = userEvent.setup()
    renderWithProviders(<RequestJournal defaultOpen />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.getByText('Content-Type')).toBeInTheDocument()
  })
})
