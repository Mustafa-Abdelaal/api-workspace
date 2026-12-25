import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockProjects, mockUser } from '@/test/handlers'
import { environmentListQueryKey } from '@/features/variables/queries/useEnvironments'
import { resetUIStore, useUIStore } from '@/lib/store'
import { resetExecutionStore, useExecutionStore } from '@/stores/executionStore'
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
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Toggle history' }))
    expect(screen.getByText('No requests yet.')).toBeInTheDocument()
  })

  it('surfaces a locally-journaled request once one exists', async () => {
    useJournalStore.getState().addEntry(entry)
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Toggle history' }))

    expect(screen.getByText('https://example.com/ping')).toBeInTheDocument()
  })

  it('loads a journaled entry back into the draft via "Load into Run"', async () => {
    useJournalStore.getState().addEntry(entry)
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)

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
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    expect(await screen.findByRole('tab', { name: 'Params' })).toHaveAttribute('aria-selected', 'true')
  })

  it('opens on Body when its draft already carries a POST', async () => {
    useUIStore.setState({
      requestDrafts: { scratchpad: { method: 'POST', url: 'https://example.com', headers: [], body: '' } },
    })
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    expect(await screen.findByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')
  })

  it('keeps Body enabled and selected when the method changes to GET, and still on POST', async () => {
    useUIStore.setState({
      requestDrafts: { scratchpad: { method: 'POST', url: 'https://example.com', headers: [], body: '' } },
    })
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    expect(await screen.findByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')

    act(() => useUIStore.getState().setDraftMethod('scratchpad', 'GET'))
    expect(screen.getByRole('tab', { name: 'Body' })).not.toBeDisabled()
    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')

    act(() => useUIStore.getState().setDraftMethod('scratchpad', 'POST'))
    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')
  })

  it('keeps the picked sub-tab across a remount', async () => {
    const user = userEvent.setup()
    const { unmount } = renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    await user.click(await screen.findByRole('tab', { name: 'Headers' }))
    unmount()

    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    expect(await screen.findByRole('tab', { name: 'Headers' })).toHaveAttribute('aria-selected', 'true')
  })
})

// UX-env-prod-send-unguarded — the Scratchpad sends against the selected project's
// environment, so a write Send there asks first like an endpoint tab does.
// UX-run-view-editor-space: the editor gets the room until the first Send, then 50/50; a dragged divider wins.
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

  it('gives the request pane the room and shrinks the response to its header row before a Send', () => {
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    expect(requestPane().style.height).toBe('')
    expect(requestPane().style.minHeight).toBe('180px')
    expect(screen.getByText('Response · nothing sent yet')).toBeInTheDocument()
  })

  it('marks the always-visible response column as the Alt+Shift+J response area', () => {
    const { container } = renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    const area = container.querySelector('[data-focus-area="response"]') as HTMLElement
    expect(area).not.toBeNull()
    expect(area.tabIndex).toBe(-1)
    expect(area.classList.contains('hidden')).toBe(false)
  })

  it('splits 50/50 once a Send has a response', () => {
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    act(() => useExecutionStore.getState().setSuccess('scratchpad', entry.response))
    expect(screen.queryByText(/nothing sent yet/)).not.toBeInTheDocument()
    expect(requestPane().style.flexGrow).toBe('1')
    expect(requestPane().style.height).toBe('')
  })

  it('resets a dragged height with a double-click on the divider', () => {
    useUIStore.setState({ requestResponseSplit: 520 })
    localStorage.setItem('postboy:request-response-split', '520')
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    fireEvent.doubleClick(screen.getByTitle('Drag to resize · Double-click to reset'))
    expect(useUIStore.getState().requestResponseSplit).toBeNull()
    expect(localStorage.getItem('postboy:request-response-split')).toBeNull()
    expect(requestPane().style.height).toBe('')
  })

  it('keeps a height the user dragged to', () => {
    useUIStore.setState({ requestResponseSplit: 520 })
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    expect(requestPane().style.height).toBe('520px')
  })

  it('stores the dragged height in px', () => {
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    const handle = screen.getByTitle('Drag to resize · Double-click to reset')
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
    const { queryClient } = renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey(projectId))).toBeDefined())

    await user.keyboard('{Control>}{Enter}{/Control}')
    const dialog = await screen.findByRole('dialog', { name: 'Send to a production environment?' })
    expect(dispatched).toBe(0)
    await user.click(within(dialog).getByRole('button', { name: 'Send to production' }))
    await waitFor(() => expect(dispatched).toBe(1))
  })
})

// UX-scratchpad-no-curl-copy — the same cURL menu and shortcuts as an endpoint tab.
describe('ScratchpadPanel — cURL actions', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
    resetJournalStore()
    useUIStore.setState({
      requestDrafts: { scratchpad: { method: 'GET', url: 'https://example.com/books', headers: [], body: '' } },
    })
  })

  it('Ctrl+Shift+C copies the request as cURL', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    await user.click(screen.getByRole('combobox', { name: 'Request URL' }))
    await user.keyboard('{Control>}{Shift>}C{/Shift}{/Control}')

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    expect(writeText.mock.calls[0][0]).toContain('https://example.com/books')
    writeText.mockRestore()
  })

  it('offers Copy and Edit as cURL in the URL bar menu, and Ctrl+E toggles the editor', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    await user.click(screen.getByRole('button', { name: 'cURL actions menu' }))
    expect(await screen.findByText('Copy as cURL')).toBeInTheDocument()
    await user.click(screen.getByText('Edit as cURL'))
    const editor = await screen.findByRole('textbox', { name: 'Edit as cURL' })
    expect((editor as HTMLTextAreaElement).value).toContain('https://example.com/books')
    expect(screen.queryByRole('tab', { name: 'Params' })).not.toBeInTheDocument()

    await user.click(editor)
    await user.keyboard('{Control>}e{/Control}')
    expect(await screen.findByRole('tab', { name: 'Params' })).toBeInTheDocument()
  })

  it('Ctrl+E with Caps Lock on opens the cURL editor', async () => {
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)

    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Request URL' }), { key: 'E', ctrlKey: true })

    expect(await screen.findByRole('textbox', { name: 'Edit as cURL' })).toBeInTheDocument()
  })

  it('Ctrl+Shift+E leaves the cURL editor closed', () => {
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)

    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Request URL' }), { key: 'E', ctrlKey: true, shiftKey: true })

    expect(screen.queryByRole('textbox', { name: 'Edit as cURL' })).not.toBeInTheDocument()
  })

  it('Apply & Exit replaces the draft with the edited command, a -u login as its Basic header', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    await user.click(screen.getByRole('button', { name: 'cURL actions menu' }))
    await user.click(await screen.findByText('Edit as cURL'))
    const editor = await screen.findByRole('textbox', { name: 'Edit as cURL' })
    fireEvent.change(editor, {
      target: { value: "curl -X POST 'https://example.com/orders' -H 'X-Trace: 1' -u alice:secret -d 'x=1'" },
    })
    await screen.findByText(/POST https:\/\/example\.com\/orders/)
    await user.click(await screen.findByRole('button', { name: /Apply/ }))

    const draft = useUIStore.getState().requestDrafts.scratchpad
    expect(draft.method).toBe('POST')
    expect(draft.url).toBe('https://example.com/orders')
    expect(draft.headers.map(({ key, value }) => ({ key, value }))).toEqual([
      { key: 'X-Trace', value: '1' },
      { key: 'Authorization', value: `Basic ${btoa('alice:secret')}` },
    ])
    expect(await screen.findByRole('tab', { name: 'Body' })).toBeInTheDocument()
  })

  it('pasting a cURL command fills the scratchpad', async () => {
    useUIStore.setState({
      requestDrafts: { scratchpad: { method: 'GET', url: '', headers: [], body: '' } },
    })
    const user = userEvent.setup()
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    await user.click(await screen.findByRole('combobox', { name: 'Request URL' }))
    await user.paste(`curl -X POST 'https://x.test/a?page=2' -H 'A: b' -d '{"k":1}'`)

    const draft = useUIStore.getState().requestDrafts.scratchpad
    expect(draft.method).toBe('POST')
    expect(draft.url).toBe('https://x.test/a?page=2')
    expect(draft.headers.map(({ key, value }) => ({ key, value }))).toEqual([{ key: 'A', value: 'b' }])
    expect(draft.body).toBe('{"k":1}')
  })

  it('Copy as fetch from the menu copies a fetch call', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    // userEvent.click on the Base UI dropdown trigger is unreliable in jsdom; fireEvent opens it.
    fireEvent.click(screen.getByRole('button', { name: 'cURL actions menu' }))
    await user.click(await screen.findByText('Copy as fetch'))

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    expect(writeText.mock.calls[0][0]).toMatch(/^fetch\("https:\/\/example\.com\/books"/)
    writeText.mockRestore()
  })

  it('Copy as Python from the menu copies a requests call', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    fireEvent.click(screen.getByRole('button', { name: 'cURL actions menu' }))
    await user.click(await screen.findByText('Copy as Python'))

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const text = writeText.mock.calls[0][0]
    expect(text).toContain('import requests')
    expect(text).toContain('requests.request("GET", url)')
    writeText.mockRestore()
  })

  it('Copy as cURL from the menu still copies cURL', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    fireEvent.click(screen.getByRole('button', { name: 'cURL actions menu' }))
    await user.click(await screen.findByText('Copy as cURL'))

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    expect(writeText.mock.calls[0][0]).toMatch(/^curl /)
    writeText.mockRestore()
  })
})

// UX-scratchpad-save-flow — Save as Endpoint has its own dialog, not Import from cURL.
describe('ScratchpadPanel — Save as Endpoint', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
    resetJournalStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('opens the save dialog once a response is in', async () => {
    useUIStore.setState({
      requestDrafts: { scratchpad: { method: 'GET', url: 'https://example.com/books', headers: [], body: '' } },
    })
    useExecutionStore.getState().setSuccess('scratchpad', { status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 5 })
    const user = userEvent.setup()
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    await user.click(screen.getByRole('button', { name: 'Save as endpoint' }))

    const dialog = await screen.findByRole('dialog', { name: 'Save as Endpoint' })
    expect(within(dialog).getByLabelText('Name')).toHaveValue('/books')
    expect(screen.queryByRole('dialog', { name: 'Import from cURL' })).not.toBeInTheDocument()

    // Ctrl+E while typing the name doesn't switch the Scratchpad behind the dialog into cURL mode.
    await user.click(within(dialog).getByLabelText('Name'))
    await user.keyboard('{Control>}e{/Control}')
    expect(screen.queryByRole('textbox', { name: 'Edit as cURL' })).not.toBeInTheDocument()
  })
})

// BUNDLE-scratchpad — the quick request's first-minute rough edges.
describe('ScratchpadPanel — first-minute fixes', () => {
  const urls: string[] = []
  const onRequestStart = ({ request }: { request: Request }) => { urls.push(`${request.method} ${request.url}`) }

  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
    resetJournalStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    urls.length = 0
    server.events.on('request:start', onRequestStart)
  })

  afterEach(() => {
    server.events.removeListener('request:start', onRequestStart)
  })

  it('an empty Send sends nothing, records nothing and puts the cursor in the address field', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    await user.click(await screen.findByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Request URL' })).toHaveFocus())
    expect(urls.filter((u) => !u.includes('/api/'))).toEqual([])
    expect(useJournalStore.getState().entries).toHaveLength(0)
    expect(useExecutionStore.getState().tabs['scratchpad']?.response ?? null).toBeNull()
  })

  it('shows no "No base URL" chip for a relative path', async () => {
    useUIStore.setState({
      requestDrafts: { scratchpad: { method: 'GET', url: '/users', headers: [], body: '' } },
    })
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    await screen.findByRole('combobox', { name: 'Request URL' })
    expect(screen.queryByText('No base URL')).not.toBeInTheDocument()
  })

  it('offers Save as Endpoint before any response is in', async () => {
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    expect(await screen.findByRole('button', { name: 'Save as endpoint' })).toBeInTheDocument()
  })

  it('offers Import from cURL in the cURL menu, the one place for it', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    expect(screen.queryByRole('button', { name: 'Import from cURL' })).not.toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'cURL actions menu' }))
    await user.click(await screen.findByText('Import from cURL'))
    expect(useUIStore.getState().curlImportDialogOpen).toBe(true)
  })

  it('makes no /projects// request while mounted', async () => {
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    await screen.findByRole('tab', { name: 'Params' })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(urls.filter((u) => u.includes('/projects//'))).toEqual([])
  })

  it('sends a bearer token set on the Auth tab, and never saves it to an endpoint', async () => {
    let authorization: string | null = null
    server.use(
      http.get('https://example.com/secure', ({ request }) => {
        authorization = request.headers.get('Authorization')
        return HttpResponse.json({ ok: true })
      }),
    )
    useUIStore.setState({
      requestDrafts: { scratchpad: { method: 'GET', url: 'https://example.com/secure', headers: [], body: '' } },
    })
    const user = userEvent.setup()
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    await user.click(await screen.findByRole('tab', { name: 'Auth' }))
    // Only a token of your own: no Inherit, no OAuth 2.0.
    expect(screen.queryByRole('button', { name: 'Inherit from Project' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'OAuth 2.0' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Bearer Token' }))
    await user.type(screen.getByRole('combobox', { name: 'Bearer token' }), 'abc123')
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(authorization).toBe('Bearer abc123'))
    expect(urls.filter((u) => /\/endpoints/.test(u) && !u.startsWith('GET'))).toEqual([])
    expect(Object.keys(useUIStore.getState().authDrafts)).toEqual(['scratchpad'])
  })

  // UX-scratchpad-auth-mask: the log is kept in this browser, so the token never is.
  it('masks the Auth token in the request log, and where the response echoes it', async () => {
    server.use(
      http.get('https://example.com/echo', ({ request }) => HttpResponse.json(
        { received: request.headers.get('Authorization') },
        { headers: { 'X-Auth-Token': 'secret-token-42' } },
      )),
    )
    useUIStore.setState({
      requestDrafts: { scratchpad: { method: 'GET', url: 'https://example.com/echo', headers: [], body: '' } },
    })
    const user = userEvent.setup()
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    await user.click(await screen.findByRole('tab', { name: 'Auth' }))
    await user.click(screen.getByRole('button', { name: 'Bearer Token' }))
    await user.type(screen.getByRole('combobox', { name: 'Bearer token' }), 'secret-token-42')
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(useJournalStore.getState().entries).toHaveLength(1))
    const [logged] = useJournalStore.getState().entries
    expect(logged.request.headers.Authorization).toBe('[redacted]')
    expect(JSON.stringify(logged)).not.toContain('secret-token-42')
    // The response on screen keeps what the server sent.
    expect(useExecutionStore.getState().tabs['scratchpad']?.response?.body).toContain('secret-token-42')
  })
})

describe('ScratchpadPanel — cURL preview with a built-in variable', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
    resetJournalStore()
  })

  it('keeps the same generated value across re-renders', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    useJournalStore.getState().addEntry({
      ...entry,
      request: { ...entry.request, url: 'https://example.com/ping/{{$guid}}' },
      url: 'https://example.com/ping/{{$guid}}',
    })
    renderWithProviders(<ScratchpadPanel tabId="scratchpad" />)
    await user.click(screen.getByRole('button', { name: 'Toggle history' }))
    await user.click(screen.getByText('https://example.com/ping/{{$guid}}'))
    await user.click(screen.getByText('Load into Run'))

    await user.keyboard('{Control>}{Shift>}C{/Shift}{/Control}')
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    // Copying flips the "copied" state, so the panel has rendered again before the second copy.
    await user.keyboard('{Control>}{Shift>}C{/Shift}{/Control}')
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2))

    expect(writeText.mock.calls[0][0]).toMatch(/ping\/[0-9a-f-]{36}/)
    expect(writeText.mock.calls[1][0]).toBe(writeText.mock.calls[0][0])
  })
})
