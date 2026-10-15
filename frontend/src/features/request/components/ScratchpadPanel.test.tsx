import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockProjects, mockUser } from '@/test/handlers'
import { environmentListQueryKey } from '@/features/variables/queries/useEnvironments'
import { resetUIStore, useUIStore } from '@/lib/store'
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

// Same opening rule as an endpoint tab (2026-10-05 UX audit UX-request-default-subtab).
describe('ScratchpadPanel — request sub-tabs', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
    resetJournalStore()
  })

  it('opens a fresh GET scratchpad on Params', async () => {
    renderWithProviders(<ScratchpadPanel />)
    expect(await screen.findByRole('tab', { name: 'Params' })).toHaveAttribute('aria-selected', 'true')
  })

  it('opens on Body when its draft already carries a POST', async () => {
    useUIStore.setState({
      requestDrafts: { scratchpad: { method: 'POST', url: 'https://example.com', headers: [], body: '' } },
    })
    renderWithProviders(<ScratchpadPanel />)
    expect(await screen.findByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')
  })

  it('shows Params while a GET disables Body, and returns to Body on POST', async () => {
    useUIStore.setState({
      requestDrafts: { scratchpad: { method: 'POST', url: 'https://example.com', headers: [], body: '' } },
    })
    renderWithProviders(<ScratchpadPanel />)
    expect(await screen.findByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')

    act(() => useUIStore.getState().setDraftMethod('scratchpad', 'GET'))
    expect(screen.getByRole('tab', { name: 'Params' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'false')

    act(() => useUIStore.getState().setDraftMethod('scratchpad', 'POST'))
    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')
  })

  it('keeps the picked sub-tab across a remount', async () => {
    const user = userEvent.setup()
    const { unmount } = renderWithProviders(<ScratchpadPanel />)
    await user.click(await screen.findByRole('tab', { name: 'Headers' }))
    unmount()

    renderWithProviders(<ScratchpadPanel />)
    expect(await screen.findByRole('tab', { name: 'Headers' })).toHaveAttribute('aria-selected', 'true')
  })
})

// UX-env-prod-send-unguarded — the Scratchpad sends against the selected project's
// environment, so a write Send there asks first like an endpoint tab does.
// UX-request-response-split (decided 2026-10-15): 40/60 until the user drags the divider.
describe('ScratchpadPanel — request/response split', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
    resetJournalStore()
    localStorage.removeItem('postboy:request-response-split')
  })

  function requestPane() {
    return screen.getByText('Scratchpad — not saved').parentElement!.parentElement!
  }

  it('gives the request pane 40% of the height by default', () => {
    renderWithProviders(<ScratchpadPanel />)
    expect(requestPane().style.height).toBe('40%')
    expect(requestPane().style.minHeight).toBe('100px')
  })

  it('keeps a height the user dragged to', () => {
    useUIStore.setState({ requestResponseSplit: 520 })
    renderWithProviders(<ScratchpadPanel />)
    expect(requestPane().style.height).toBe('520px')
  })

  it('stores the dragged height in px', () => {
    renderWithProviders(<ScratchpadPanel />)
    const handle = screen.getByTitle('Drag to resize')
    // jsdom lays nothing out, so the drag clamps to the 100px minimum.
    fireEvent.mouseDown(handle)
    fireEvent.mouseMove(document, { clientY: 300 })
    fireEvent.mouseUp(document)
    expect(useUIStore.getState().requestResponseSplit).toBe(100)
    expect(localStorage.getItem('postboy:request-response-split')).toBe('100')
    expect(requestPane().style.height).toBe('100px')
  })
})

describe('ScratchpadPanel — production environment confirmation', () => {
  const API = 'http://localhost:8000/api'
  const projectId = mockProjects[0].id

  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
    resetJournalStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('asks before a POST Send on Ctrl/Cmd+Enter and sends once confirmed', async () => {
    let dispatched = 0
    server.use(
      http.get(`${API}/projects/${projectId}/environments`, () =>
        HttpResponse.json({ data: [{ id: 'env-prod', project_id: projectId, name: 'prod-eu', is_active: true, created_at: '', updated_at: '' }] }),
      ),
      http.post('https://example.com/scratch', () => { dispatched += 1; return HttpResponse.json({ ok: true }) }),
    )
    useUIStore.setState({
      selectedProjectId: projectId,
      activeEnvironmentId: 'env-prod',
      requestDrafts: { scratchpad: { method: 'POST', url: 'https://example.com/scratch', headers: [], body: '' } },
    })
    const user = userEvent.setup()
    const { queryClient } = renderWithProviders(<ScratchpadPanel />)
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey(projectId))).toBeDefined())

    await user.keyboard('{Control>}{Enter}{/Control}')
    const dialog = await screen.findByRole('dialog', { name: 'Send to a production environment?' })
    expect(dispatched).toBe(0)
    await user.click(within(dialog).getByRole('button', { name: 'Send to production' }))
    await waitFor(() => expect(dispatched).toBe(1))
  })
})
