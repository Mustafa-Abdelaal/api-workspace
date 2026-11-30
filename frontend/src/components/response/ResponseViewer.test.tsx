import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockResources, mockEndpoints } from '@/test/handlers'
import { toast } from 'sonner'
import { COPY_FAILED_MESSAGE } from '@/lib/clipboard'
import { BROWSER_CONNECT_FAILED_MESSAGE } from '@/lib/requestDispatcher'
import { ResponseViewer } from './ResponseViewer'
import type { ExecutionRequest, ExecutionResponse, JournalEntry } from '@/types/execution'
import type { Endpoint } from '@/types/endpoint'
import { environmentListQueryKey } from '@/features/variables/queries/useEnvironments'

const API = 'http://localhost:8000/api'
const RESOURCE_ID = mockResources[0].id
// A bare Resource at the response root — what a linked `resource_id` always meant before ADR 030.
const ENDPOINT: Endpoint = { ...mockEndpoints[0], resource_id: RESOURCE_ID, response_wrapped: false }

const TAB_ID = 'rv-test-tab'

function seedResponse(response: ExecutionResponse) {
  useExecutionStore.getState().setSuccess(TAB_ID, response)
}

function ok(overrides: Partial<ExecutionResponse> = {}): ExecutionResponse {
  return {
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'application/json' },
    body: '{"hello":"world"}',
    durationMs: 120,
    ...overrides,
  }
}

function render() {
  return renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
}

describe('ResponseViewer', () => {
  beforeEach(() => {
    resetExecutionStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  // ── Idle / no result ───────────────────────────────────────────────────────

  it('shows the idle placeholder when no execution exists', () => {
    render()
    expect(screen.getByText('No response yet')).toBeInTheDocument()
    // The sentence that used to sit under it is a tooltip, not text.
    expect(screen.queryByText(/to inspect its status, body, headers and timing/)).not.toBeInTheDocument()
  })

  // ── Screen-reader announcements (WCAG 4.1.3) ──────────────────────────────

  it('announces the status, time and size of a landed response in a polite live region', () => {
    seedResponse(ok({ status: 404, statusText: 'Not Found', durationMs: 91, body: '{"a":1}' }))
    render()
    const live = screen.getByText('404 Not Found, 91 ms, 7 B')
    expect(live).toHaveAttribute('aria-live', 'polite')
    expect(live).toHaveClass('sr-only')
  })

  it('announces a failed request', () => {
    useExecutionStore.getState().setError(TAB_ID, 'Network down')
    render()
    const live = screen.getByText('Request failed: Network down', { selector: '[aria-live]' })
    expect(live).toHaveAttribute('aria-live', 'polite')
  })

  // ── Stopped by the user ───────────────────────────────────────────────────

  it('a stopped Send keeps the last response under a neutral note, not a failure', () => {
    seedResponse(ok())
    const previous = useExecutionStore.getState().tabs[TAB_ID]
    useExecutionStore.getState().setLoading(TAB_ID)
    useExecutionStore.getState().setStopped(TAB_ID, previous)
    render()

    expect(screen.getByText('Request stopped — showing the last response')).toBeInTheDocument()
    expect(screen.getByLabelText('Response status code')).toHaveTextContent('200 OK')
    expect(screen.queryByText('Request Failed')).not.toBeInTheDocument()
    expect(screen.getByText('Request stopped', { selector: '[aria-live]' })).toBeInTheDocument()
  })

  it('a stopped Send after a failure keeps that failure under the stopped note', () => {
    useExecutionStore.getState().setError(TAB_ID, 'Network down')
    const previous = useExecutionStore.getState().tabs[TAB_ID]
    useExecutionStore.getState().setLoading(TAB_ID)
    useExecutionStore.getState().setStopped(TAB_ID, previous)
    render()

    expect(screen.getByText('Request stopped — showing the last result')).toBeInTheDocument()
    expect(screen.getByText('Network down')).toBeInTheDocument()
  })

  it('a stopped first Send shows a neutral stopped state instead of a failure', () => {
    useExecutionStore.getState().setLoading(TAB_ID)
    useExecutionStore.getState().setStopped(TAB_ID, undefined)
    render()

    expect(screen.getByText('Request stopped', { selector: 'span:not([aria-live])' })).toBeInTheDocument()
    expect(screen.queryByText('No response yet')).not.toBeInTheDocument()
    expect(screen.queryByText('Request Failed')).not.toBeInTheDocument()
  })

  it('keeps the same live region mounted when the result replaces the empty state', () => {
    render()
    const before = document.querySelector('[aria-live="polite"]')
    expect(before).toHaveTextContent('')
    act(() => {
      seedResponse(ok())
    })
    expect(document.querySelector('[aria-live="polite"]')).toBe(before)
    expect(before).toHaveTextContent('200 OK, 120 ms, 17 B')
  })

  // ── Status display ─────────────────────────────────────────────────────────

  it('renders the status code and text', () => {
    seedResponse(ok({ status: 201, statusText: 'Created' }))
    render()
    expect(screen.getByLabelText('Response status code')).toHaveTextContent('201 Created')
  })

  it('renders "Error <message>" for status 0', () => {
    seedResponse(ok({ status: 0, statusText: 'Failed to fetch', body: '', durationMs: 5 }))
    render()
    expect(screen.getByLabelText('Response status code')).toHaveTextContent('Error Failed to fetch')
  })

  // ── Status colour semantics ────────────────────────────────────────────────

  it('applies green class for 2xx status', () => {
    seedResponse(ok({ status: 200 }))
    render()
    expect(screen.getByLabelText('Response status code')).toHaveClass('text-green-700')
  })

  it('applies blue class for 3xx status', () => {
    seedResponse(ok({ status: 301, statusText: 'Moved Permanently' }))
    render()
    expect(screen.getByLabelText('Response status code')).toHaveClass('text-blue-700')
  })

  it('applies yellow class for 4xx status', () => {
    seedResponse(ok({ status: 422, statusText: 'Unprocessable' }))
    render()
    expect(screen.getByLabelText('Response status code')).toHaveClass('text-yellow-700')
  })

  it('applies red class for 5xx status', () => {
    seedResponse(ok({ status: 500, statusText: 'Server Error' }))
    render()
    expect(screen.getByLabelText('Response status code')).toHaveClass('text-red-700')
  })

  it('applies muted class for status 0', () => {
    seedResponse(ok({ status: 0, statusText: 'Network error', body: '', durationMs: 1 }))
    render()
    expect(screen.getByLabelText('Response status code')).toHaveClass('text-muted-foreground')
  })

  // ── Latency display ────────────────────────────────────────────────────────

  it('renders the latency in ms', () => {
    seedResponse(ok({ durationMs: 137 }))
    render()
    expect(screen.getByLabelText('Response time')).toHaveTextContent('137 ms')
  })

  it('applies green latency class for < 200 ms', () => {
    seedResponse(ok({ durationMs: 100 }))
    render()
    expect(screen.getByLabelText('Response time')).toHaveClass('text-green-700', 'dark:text-green-400')
  })

  it('applies yellow latency class for 200–800 ms', () => {
    seedResponse(ok({ durationMs: 500 }))
    render()
    expect(screen.getByLabelText('Response time')).toHaveClass('text-yellow-700', 'dark:text-yellow-400')
  })

  it('applies red latency class for > 800 ms', () => {
    seedResponse(ok({ durationMs: 1200 }))
    render()
    expect(screen.getByLabelText('Response time')).toHaveClass('text-red-700', 'dark:text-red-400')
  })

  // ── Body tab (default) ─────────────────────────────────────────────────────

  it('defaults to the Body tab with Pretty mode', () => {
    seedResponse(ok())
    render()
    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'pretty' })).toHaveAttribute('aria-selected', 'true')
    // In pretty mode, JSON is rendered as a tree with key/value pairs
    expect(screen.getByText((content) => content.includes('hello'))).toBeInTheDocument()
    expect(screen.getByText((content) => content.includes('world'))).toBeInTheDocument()
  })

  it('shows "(empty response)" in raw mode when body is empty', () => {
    seedResponse(ok({ body: '' }))
    render()
    expect(screen.getByText('(empty response)')).toBeInTheDocument()
  })

  it('switches to Pretty mode and renders the JSON tree', async () => {
    const user = userEvent.setup()
    seedResponse(ok({ body: '{"name":"Alice"}' }))
    render()

    await user.click(screen.getByRole('tab', { name: 'pretty' }))

    expect(screen.getByLabelText('Response tree')).toBeInTheDocument()
    expect(screen.getByText('Alice')).toBeInTheDocument()
  })

  it('puts the response back where it was scrolled when the tab is revisited, and starts at the top for a new response', async () => {
    const user = userEvent.setup()
    seedResponse(ok({ body: '{"name":"Alice"}' }))
    const first = render()
    const openTree = async () => {
      if (!screen.queryByLabelText('Response tree')) await user.click(screen.getByRole('tab', { name: 'pretty' }))
      return screen.getByLabelText('Response tree')
    }
    const box = await openTree()
    box.scrollTop = 240
    fireEvent.scroll(box)
    first.unmount()

    const second = render()
    expect((await openTree()).scrollTop).toBe(240)
    second.unmount()

    // A new Send lands a new response object: the reader starts at the top.
    seedResponse(ok({ body: '{"name":"Alice"}' }))
    const third = render()
    expect((await openTree()).scrollTop).toBe(0)
    third.unmount()
  })

  it('shows a parse-error warning in Pretty mode for non-JSON body', async () => {
    const user = userEvent.setup()
    seedResponse(ok({ body: 'not json at all' }))
    render()

    await user.click(screen.getByRole('tab', { name: 'pretty' }))

    expect(screen.getByText('Could not parse response as JSON')).toBeInTheDocument()
    expect(screen.getByText('not json at all')).toBeInTheDocument()
  })

  it('labels a non-JSON body by its Content-Type header, matched case-insensitively', async () => {
    const user = userEvent.setup()
    seedResponse(ok({ status: 405, statusText: 'Method Not Allowed', headers: { 'Content-Type': 'text/html' }, body: '<h1>405</h1>' }))
    render()

    await user.click(screen.getByRole('tab', { name: 'pretty' }))

    expect(screen.getByText('HTML response · text/html')).toBeInTheDocument()
    expect(screen.queryByText('Could not parse response as JSON')).not.toBeInTheDocument()
  })

  // ── Expand all / Collapse all ──────────────────────────────────────────────

  it('shows Expand all / Collapse all only in Body tab + Pretty mode', async () => {
    const user = userEvent.setup()
    seedResponse(ok({ body: '{"a":{"b":1}}' }))
    render()

    expect(screen.getByLabelText('Expand all')).toBeInTheDocument()
    expect(screen.getByLabelText('Collapse all')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'raw' }))
    expect(screen.queryByLabelText('Expand all')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Collapse all')).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /^Headers/ }))
    expect(screen.queryByLabelText('Expand all')).not.toBeInTheDocument()
  })

  // Nothing to expand in an HTML/text body (2026-10-05 UX audit UX-response-extract-nonjson).
  it('hides Expand all / Collapse all for a body that is not JSON', () => {
    seedResponse(ok({ headers: { 'content-type': 'text/html' }, body: '<h1>Hi</h1>' }))
    render()

    expect(screen.getByText('HTML response · text/html')).toBeInTheDocument()
    expect(screen.queryByLabelText('Expand all')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Collapse all')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Copy response body')).toBeInTheDocument()
  })

  // ── Save to file, cookies, timing breakdown ───────────────────────────────

  it('saves the body as a file named after the endpoint, with an extension from the content type', async () => {
    let saved: Blob | undefined
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      saved = blob as Blob
      return 'blob:test'
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    let fileName = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      fileName = this.download
    })
    seedResponse(ok())
    renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={{ ...ENDPOINT, name: 'List users' }} />)

    fireEvent.click(screen.getByLabelText('Save response body to a file'))

    expect(fileName).toBe('List users.json')
    expect(await saved?.text()).toBe('{"hello":"world"}')
    vi.restoreAllMocks()
  })

  it('saves an image response from its bytes, as a .png, not from the text note', async () => {
    let saved: Blob | undefined
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      saved = blob as Blob
      return 'blob:test'
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    let fileName = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      fileName = this.download
    })
    seedResponse(
      ok({
        headers: { 'content-type': 'image/png' },
        body: '[Binary response, 4 bytes]',
        bodyBase64: btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47)),
      }),
    )
    renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={{ ...ENDPOINT, name: 'Logo' }} />)

    fireEvent.click(screen.getByLabelText('Save response body to a file'))

    expect(fileName).toBe('Logo.png')
    expect(Array.from(new Uint8Array(await saved!.arrayBuffer()))).toEqual([0x89, 0x50, 0x4e, 0x47])
    vi.restoreAllMocks()
  })

  it('shows a Cookies tab only when the response set cookies', () => {
    seedResponse(ok({ headers: { 'content-type': 'application/json', 'Set-Cookie': 'sid=abc; Path=/; HttpOnly\nprefs=dark' } }))
    render()

    fireEvent.click(screen.getByRole('tab', { name: 'Cookies (2)' }))

    expect(screen.getByText('sid')).toBeInTheDocument()
    expect(screen.getByText('abc')).toBeInTheDocument()
    expect(screen.getByText('prefs')).toBeInTheDocument()
  })

  it('has no Cookies tab without a Set-Cookie header', () => {
    seedResponse(ok())
    render()
    expect(screen.queryByRole('tab', { name: /Cookies/ })).not.toBeInTheDocument()
  })

  it('falls back to the Body tab when a new response sets no cookies', () => {
    seedResponse(ok({ headers: { 'content-type': 'application/json', 'Set-Cookie': 'sid=abc' } }))
    render()
    fireEvent.click(screen.getByRole('tab', { name: 'Cookies (1)' }))

    act(() => seedResponse(ok()))

    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByText('No cookies set.')).not.toBeInTheDocument()
  })

  it('opens the time breakdown from the time badge when the proxy sent one', async () => {
    seedResponse(ok({ timings: { dns: 2, connect: 10, tls: 30, wait: 60, download: 18 } }))
    render()

    await userEvent.click(screen.getByRole('button', { name: 'Response time 120 ms' }))

    expect(await screen.findByText('Download')).toBeInTheDocument()
    expect(screen.getByText('TLS')).toBeInTheDocument()
  })

  it('keeps the time a plain label without a breakdown (history rows, direct sends)', () => {
    seedResponse(ok())
    render()
    expect(screen.getByLabelText('Response time').tagName).toBe('SPAN')
  })

  // fireEvent, not userEvent: userEvent.setup() swaps in its own clipboard stub.
  it('shows a check once the browser accepts the copied body', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    seedResponse(ok())
    render()

    await act(async () => {
      fireEvent.click(screen.getByLabelText('Copy response body'))
    })

    expect(writeText).toHaveBeenCalledWith('{"hello":"world"}')
    expect(screen.getByLabelText('Copy response body').querySelector('.lucide-check')).toBeInTheDocument()
    writeText.mockRestore()
  })

  it('shows no check and says so when the browser refuses to copy the body', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new DOMException('Denied', 'NotAllowedError'))
    const toastError = vi.spyOn(toast, 'error')
    seedResponse(ok())
    render()

    await act(async () => {
      fireEvent.click(screen.getByLabelText('Copy response body'))
    })

    expect(screen.getByLabelText('Copy response body').querySelector('.lucide-check')).not.toBeInTheDocument()
    expect(toastError).toHaveBeenCalledWith(COPY_FAILED_MESSAGE)
    writeText.mockRestore()
    toastError.mockRestore()
  })

  it('expands every nested node when Expand all is clicked', async () => {
    const user = userEvent.setup()
    // small bodies open every level by default (open-all limit), so collapse first to
    // prove Expand all re-opens the innermost node
    seedResponse(ok({ body: '{"a":{"b":{"c":{"deep":"value"}}}}' }))
    render()

    expect(screen.getByText((c) => c.includes('deep'))).toBeInTheDocument()

    await user.click(screen.getByLabelText('Collapse all'))

    expect(screen.queryByText((c) => c.includes('deep'))).not.toBeInTheDocument()

    await user.click(screen.getByLabelText('Expand all'))

    expect(screen.getByText((c) => c.includes('deep'))).toBeInTheDocument()
    expect(screen.getByText('value')).toBeInTheDocument()
  })

  it('collapses every node to the root when Collapse all is clicked', async () => {
    const user = userEvent.setup()
    seedResponse(ok({ body: '{"a":{"b":1}}' }))
    render()

    expect(screen.getByText((c) => c.includes('b'))).toBeInTheDocument()

    await user.click(screen.getByLabelText('Collapse all'))

    expect(screen.queryByText((c) => c.includes('"b"'))).not.toBeInTheDocument()
  })

  // ── Headers tab ────────────────────────────────────────────────────────────

  it('shows the header count in the Headers tab label', () => {
    seedResponse(ok({ headers: { 'content-type': 'application/json', 'x-id': '42' } }))
    render()
    expect(screen.getByRole('tab', { name: 'Headers (2)' })).toBeInTheDocument()
  })

  it('switches to Headers tab and renders header entries', async () => {
    const user = userEvent.setup()
    seedResponse(ok({ headers: { 'x-request-id': 'abc-123' } }))
    render()

    await user.click(screen.getByRole('tab', { name: /Headers/ }))

    expect(screen.getByText('x-request-id')).toBeInTheDocument()
    expect(screen.getByText('abc-123')).toBeInTheDocument()
  })

  it('shows the empty-headers message when no response headers were captured', async () => {
    const user = userEvent.setup()
    seedResponse(ok({ headers: {} }))
    render()

    await user.click(screen.getByRole('tab', { name: 'Headers (0)' }))

    expect(screen.getByText('No response headers captured.')).toBeInTheDocument()
  })

  // ── Reactive update ────────────────────────────────────────────────────────

  it('updates reactively when the executionStore response changes', async () => {
    render()
    expect(screen.getByText('No response yet')).toBeInTheDocument()

    act(() => {
      useExecutionStore.getState().setSuccess(TAB_ID, ok({ status: 201, statusText: 'Created' }))
    })

    await waitFor(() =>
      expect(screen.getByLabelText('Response status code')).toHaveTextContent('201 Created'),
    )
    expect(screen.queryByText('No response yet')).not.toBeInTheDocument()
  })

  // ── Drift detection ────────────────────────────────────────────────────────

  it('shows no drift badge when resourceId is not provided', () => {
    seedResponse(ok({ body: '{}' }))
    renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
    expect(screen.queryByLabelText(/drift violations/i)).not.toBeInTheDocument()
  })

  it('shows no drift badge when response matches the schema', async () => {
    // mockResourceFields: id (string, required), name (string, required)
    seedResponse(ok({ body: '{"id":"abc","name":"Alice"}' }))
    renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} />)

    await waitFor(() =>
      expect(screen.queryByLabelText(/drift violations/i)).not.toBeInTheDocument(),
    )
  })

  it('shows a drift count badge in the Body tab when violations exist', async () => {
    seedResponse(ok({ body: '{"id":"abc"}' })) // missing required "name"
    renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} />)

    await waitFor(() =>
      expect(screen.getByLabelText('1 drift violations')).toBeInTheDocument(),
    )
  })

  it('shows the DriftReport in the Validation tab when violations exist', async () => {
    const user = userEvent.setup()
    seedResponse(ok({ body: '{"id":"abc"}' }))
    renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} />)

    // Wait for drift badge to confirm violations are detected, then open Validation tab
    await waitFor(() => expect(screen.getByLabelText('1 drift violations')).toBeInTheDocument())
    await user.click(screen.getByRole('tab', { name: /^Validation/ }))

    expect(screen.getByLabelText('Drift violations')).toBeInTheDocument()
    expect(screen.getByText('Missing Required')).toBeInTheDocument()
  })

  it('opens the Validation tab when the summary card asks for it, for this tab only', async () => {
    seedResponse(ok({ body: '{"id":"abc"}' }))
    renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} />)
    await waitFor(() => expect(screen.getByLabelText('1 drift violations')).toBeInTheDocument())

    act(() => useUIStore.getState().requestValidationTab('some-other-tab'))
    expect(screen.queryByLabelText('Drift violations')).not.toBeInTheDocument()

    act(() => useUIStore.getState().requestValidationTab(TAB_ID))
    expect(await screen.findByLabelText('Drift violations')).toBeInTheDocument()
  })

  it('does not replay an old Validation request when the panel remounts', async () => {
    seedResponse(ok({ body: '{"id":"abc"}' }))
    useUIStore.getState().requestValidationTab(TAB_ID)
    renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} />)
    await waitFor(() => expect(screen.getByLabelText('1 drift violations')).toBeInTheDocument())

    expect(screen.queryByLabelText('Drift violations')).not.toBeInTheDocument()
  })

  it('hides the DriftReport when a schema-matching response replaces a violating one', async () => {
    seedResponse(ok({ body: '{"id":"abc"}' }))
    renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} />)

    await waitFor(() =>
      expect(screen.getByLabelText('1 drift violations')).toBeInTheDocument(),
    )

    act(() => {
      useExecutionStore.getState().setSuccess(TAB_ID, ok({ body: '{"id":"abc","name":"Alice"}' }))
    })

    await waitFor(() =>
      expect(screen.queryByLabelText(/drift violations/i)).not.toBeInTheDocument(),
    )
  })

  // ── Request-level failure vs. contract drift (P1-4) ────────────────────────

  it('shows a "contract not evaluated" indicator, not a drift count, in the tab label for a 401 response', async () => {
    seedResponse(ok({ status: 401, statusText: 'Unauthorized', body: '{"message":"Unauthenticated."}' }))
    renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} />)

    await waitFor(() =>
      expect(screen.getByLabelText('Contract not evaluated — request failed')).toBeInTheDocument(),
    )
    expect(screen.queryByLabelText(/drift violations/i)).not.toBeInTheDocument()
  })

  it('shows a "Request failed" message, not DriftReport, in the Validation tab for a 401 response', async () => {
    const user = userEvent.setup()
    seedResponse(ok({ status: 401, statusText: 'Unauthorized', body: '{"message":"Unauthenticated."}' }))
    renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} />)

    await waitFor(() =>
      expect(screen.getByLabelText('Contract not evaluated — request failed')).toBeInTheDocument(),
    )
    await user.click(screen.getByRole('tab', { name: /^Validation/ }))

    expect(screen.getByText(/request failed \(401\)/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('Drift violations')).not.toBeInTheDocument()
    expect(
      screen.queryByText('No contract violations — response matches the linked resource schema.'),
    ).not.toBeInTheDocument()
  })

  // ── A body that isn't JSON can't be checked (it must not claim a match) ─────

  it('marks a 200 text/html response as not checked, not as matching, in the tab label and the Validation tab', async () => {
    const user = userEvent.setup()
    seedResponse(ok({ headers: { 'Content-Type': 'text/html; charset=UTF-8' }, body: '<!doctype html><p>Hi</p>' }))
    renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} />)

    await waitFor(() =>
      expect(screen.getByLabelText("Not checked against the contract — the response isn't JSON (text/html)")).toBeInTheDocument(),
    )
    expect(screen.queryByLabelText(/drift violations/i)).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /^Validation/ }))

    expect(screen.getByText("Not checked against the contract — the response isn't JSON (text/html).")).toBeInTheDocument()
    expect(
      screen.queryByText('No contract violations — response matches the linked resource schema.'),
    ).not.toBeInTheDocument()
  })

  it('shows a "Contract not evaluated" note in the Request Failed state when a resource is linked (P1-4 follow-up)', async () => {
    // useExecuteRequest.ts routes a dispatch-level failure (status:0) to setError, never
    // setSuccess — response stays null and the component takes its early-return path.
    useExecutionStore.getState().setError(TAB_ID, 'Failed to fetch')
    renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} />)

    expect(await screen.findByText('Request Failed')).toBeInTheDocument()
    expect(screen.getByText('Contract not evaluated')).toBeInTheDocument()
  })

  it('omits the "Contract not evaluated" note in the Request Failed state when no resource is linked', async () => {
    useExecutionStore.getState().setError(TAB_ID, 'Failed to fetch')
    renderWithProviders(<ResponseViewer tabId={TAB_ID} />)

    expect(await screen.findByText('Request Failed')).toBeInTheDocument()
    expect(screen.queryByText('Contract not evaluated')).not.toBeInTheDocument()
  })

  it('a browser connection failure shows the heading and two causes', () => {
    useExecutionStore.getState().setError(TAB_ID, BROWSER_CONNECT_FAILED_MESSAGE)
    const { unmount } = renderWithProviders(<ResponseViewer tabId={TAB_ID} />)

    expect(screen.getByText('Could not connect')).toBeInTheDocument()
    expect(screen.getByText('Blocked by the browser (CORS)')).toBeInTheDocument()
    expect(screen.queryByText('Request Failed')).not.toBeInTheDocument()

    unmount()
    resetExecutionStore()
    useExecutionStore.getState().setError(TAB_ID, 'Network down')
    renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
    expect(screen.getByText('Request Failed')).toBeInTheDocument()
    expect(screen.getByText('Network down')).toBeInTheDocument()
  })

  it('shows the expected-fields checklist in the Validation tab, including missing fields', async () => {
    const user = userEvent.setup()
    // mockResourceFields: id (string, required), name (string, required) — response omits "name"
    seedResponse(ok({ body: '{"id":"abc"}' }))
    renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} />)

    await waitFor(() => expect(screen.getByLabelText('1 drift violations')).toBeInTheDocument())
    await user.click(screen.getByRole('tab', { name: /^Validation/ }))

    const checklist = within(screen.getByLabelText('Expected fields checklist'))
    expect(checklist.getByText('id')).toBeInTheDocument()
    expect(checklist.getByText('name')).toBeInTheDocument()
    expect(checklist.getByText('Present')).toBeInTheDocument()
    expect(checklist.getByText('Missing')).toBeInTheDocument()
  })

  it('still shows the checklist in the Validation tab when there are no violations', async () => {
    const user = userEvent.setup()
    seedResponse(ok({ body: '{"id":"abc","name":"Alice"}' }))
    renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} />)

    await waitFor(() =>
      expect(screen.queryByLabelText(/drift violations/i)).not.toBeInTheDocument(),
    )
    await user.click(screen.getByRole('tab', { name: /^Validation/ }))

    expect(screen.getByText('No contract violations — response matches the linked resource schema.')).toBeInTheDocument()
    expect(screen.getByLabelText('Expected fields checklist')).toBeInTheDocument()
  })

  it('shows no drift badge when resource fields endpoint returns empty list', async () => {
    server.use(
      http.get(`${API}/resources/:resourceId/fields`, () =>
        HttpResponse.json({ data: [] }),
      ),
    )
    seedResponse(ok({ body: '{}' }))
    renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} />)

    await waitFor(() =>
      expect(screen.queryByLabelText(/drift violations/i)).not.toBeInTheDocument(),
    )
  })

  // ── Response area fills space (U1) ───────────────────────────────────────────

  it('result root takes the remaining height — has flex-1 and min-h-0', () => {
    seedResponse(ok())
    render()
    const root = screen.getByLabelText('Response status code').closest('.flex-col')
    expect(root).toHaveClass('flex-1')
    expect(root).toHaveClass('min-h-0')
  })

  it('Headers table wrapper takes the remaining height — has flex-1 min-h-24 overflow-auto and not max-h-72', async () => {
    const user = userEvent.setup()
    seedResponse(ok({ headers: { 'x-request-id': 'abc-123' } }))
    render()
    await user.click(screen.getByRole('tab', { name: /Headers/ }))
    const headerCell = screen.getByText('x-request-id')
    const wrapper = headerCell.closest('.flex-1')
    expect(wrapper).toHaveClass('flex-1')
    expect(wrapper).toHaveClass('min-h-24')
    expect(wrapper).toHaveClass('overflow-auto')
    expect(wrapper).not.toHaveClass('max-h-72')
  })

  // ── From marker: response sent with another environment ─────────────────

  function renderWithEnvironments(activeEnvironmentId: string | null) {
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({
          data: [
            { id: 'env-local', project_id: 'proj-1', name: 'Local', is_active: true, created_at: '', updated_at: '' },
            { id: 'env-dev', project_id: 'proj-1', name: 'Dev', is_active: true, created_at: '', updated_at: '' },
          ],
        }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId })
    return renderWithProviders(<ResponseViewer tabId={TAB_ID} projectId="proj-1" />)
  }

  it('shows the From marker when the selected environment differs from the sending one', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, ok(), { id: 'env-local', name: 'Local' })
    const { queryClient } = renderWithEnvironments('env-dev')
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())
    const marker = await screen.findByText('From Local')
    expect(marker).toBeInTheDocument()
    expect(marker).toHaveAttribute('title', expect.stringContaining('Dev'))
  })

  it('omits the From marker when the selected environment is the sending one', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, ok(), { id: 'env-local', name: 'Local' })
    const { queryClient } = renderWithEnvironments('env-dev')
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())
    await screen.findByText('From Local')  // marker must appear first — only the new code renders it
    act(() => {
      useUIStore.setState({ activeEnvironmentId: 'env-local' })
    })
    expect(screen.queryByText(/^From /)).not.toBeInTheDocument()
  })

  it('omits the From marker when no environment was recorded', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, ok(), { id: 'env-local', name: 'Local' })
    const { queryClient } = renderWithEnvironments('env-dev')
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())
    await screen.findByText('From Local')  // marker must appear first — only the new code renders it
    act(() => {
      useExecutionStore.getState().setSuccess(TAB_ID, ok())  // clears sentEnvironment to null
    })
    expect(screen.queryByText(/^From /)).not.toBeInTheDocument()
  })

  it('removes the From marker when switching back to the sending environment', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, ok(), { id: 'env-local', name: 'Local' })
    const { queryClient } = renderWithEnvironments('env-dev')
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())
    await screen.findByText('From Local')
    act(() => {
      useUIStore.setState({ activeEnvironmentId: 'env-local' })
    })
    expect(screen.queryByText(/^From /)).not.toBeInTheDocument()
  })

  // ── History tab Now | Recorded switch ─────────────────────────────────────

  const RECORDED_REQUEST: ExecutionRequest = {
    method: 'GET',
    url: 'http://localhost:8000/api/users',
    headers: {},
    body: null,
  }
  const OTHER_REQUEST: ExecutionRequest = {
    method: 'GET',
    url: 'http://localhost:8000/api/users',
    headers: {},
    body: null,
  }
  const RECORDED_RESPONSE: ExecutionResponse = {
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'application/json' },
    body: '{"yesterday":"answer"}',
    durationMs: 100,
  }
  const NEW_RESPONSE: ExecutionResponse = ok({ status: 201, statusText: 'Created', body: '{"today":"answer"}' })

  const seedHistoryTab = (entry: JournalEntry) => {
    useExecutionStore.getState().setRecordedEntry(TAB_ID, entry)
    useExecutionStore.getState().setSuccess(TAB_ID, entry.response)
    useExecutionStore.getState().setLastExecutedRequest(TAB_ID, entry.request)
  }

  const historyEntry = (overrides: Partial<JournalEntry> = {}): JournalEntry => ({
    id: 'hist-1',
    endpointName: 'List users',
    endpointId: ENDPOINT.id,
    method: 'GET',
    url: 'http://localhost:8000/api/users',
    status: 200,
    durationMs: 100,
    timestamp: '2026-11-01T10:00:00Z',
    request: RECORDED_REQUEST,
    response: RECORDED_RESPONSE,
    ...overrides,
  })

  describe('History tab Now | Recorded switch', () => {
    it('shows no switch before the History tab has sent again', () => {
      seedHistoryTab(historyEntry())
      render()
      expect(screen.queryByRole('tab', { name: 'Recorded' })).not.toBeInTheDocument()
      expect(screen.queryByRole('tab', { name: 'Now' })).not.toBeInTheDocument()
      expect(screen.getByLabelText('Response status code')).toHaveTextContent('200 OK')
      expect(screen.getByText((c) => c.includes('yesterday'))).toBeInTheDocument()

      // A second Send (different request, new response) must bring the switch up, Now selected —
      // the pre-change code never renders it.
      act(() => {
        useExecutionStore.getState().setLastExecutedRequest(TAB_ID, OTHER_REQUEST)
        useExecutionStore.getState().setSuccess(TAB_ID, NEW_RESPONSE)
      })
      expect(screen.getByRole('tab', { name: 'Now' })).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByRole('tab', { name: 'Recorded' })).toBeInTheDocument()
      expect(screen.getByLabelText('Response status code')).toHaveTextContent('201 Created')
      expect(screen.getByText((c) => c.includes('today'))).toBeInTheDocument()
    })

    it('shows the switch after a Send, on Now', () => {
      seedHistoryTab(historyEntry())
      useExecutionStore.getState().setLastExecutedRequest(TAB_ID, OTHER_REQUEST)
      useExecutionStore.getState().setSuccess(TAB_ID, NEW_RESPONSE)
      render()
      expect(screen.getByRole('tab', { name: 'Now' })).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByRole('tab', { name: 'Recorded' })).toBeInTheDocument()
      expect(screen.getByLabelText('Response status code')).toHaveTextContent('201 Created')
      expect(screen.getByText((c) => c.includes('today'))).toBeInTheDocument()
    })

    it('Recorded shows the recorded status and body, and Now brings the new one back', () => {
      seedHistoryTab(historyEntry())
      useExecutionStore.getState().setLastExecutedRequest(TAB_ID, OTHER_REQUEST)
      useExecutionStore.getState().setSuccess(TAB_ID, NEW_RESPONSE)
      render()
      expect(screen.getByText((c) => c.includes('today'))).toBeInTheDocument()
      expect(screen.queryByText((c) => c.includes('yesterday'))).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('tab', { name: 'Recorded' }))
      expect(screen.getByRole('tab', { name: 'Recorded' })).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByLabelText('Response status code')).toHaveTextContent('200 OK')
      expect(screen.getByText((c) => c.includes('yesterday'))).toBeInTheDocument()
      expect(screen.queryByText((c) => c.includes('today'))).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('tab', { name: 'Now' }))
      expect(screen.getByRole('tab', { name: 'Now' })).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByLabelText('Response status code')).toHaveTextContent('201 Created')
      expect(screen.getByText((c) => c.includes('today'))).toBeInTheDocument()
      expect(screen.queryByText((c) => c.includes('yesterday'))).not.toBeInTheDocument()
    })

    it('Recorded hides the Validation tab', () => {
      seedHistoryTab(historyEntry())
      useExecutionStore.getState().setLastExecutedRequest(TAB_ID, OTHER_REQUEST)
      useExecutionStore.getState().setSuccess(TAB_ID, NEW_RESPONSE)
      renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} />)
      expect(screen.getByRole('tab', { name: /^Validation/ })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('tab', { name: 'Recorded' }))
      expect(screen.queryByRole('tab', { name: /^Validation/ })).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('tab', { name: 'Now' }))
      expect(screen.getByRole('tab', { name: /^Validation/ })).toBeInTheDocument()
    })

    it('the From environment marker shows on Now and is gone on Recorded', async () => {
      seedHistoryTab(historyEntry())
      useExecutionStore.getState().setLastExecutedRequest(TAB_ID, OTHER_REQUEST)
      useExecutionStore.getState().setSuccess(TAB_ID, NEW_RESPONSE, { id: 'env-local', name: 'Local' })
      server.use(
        http.get(`${API}/projects/proj-1/environments`, () =>
          HttpResponse.json({
            data: [
              { id: 'env-local', project_id: 'proj-1', name: 'Local', is_active: true, created_at: '', updated_at: '' },
              { id: 'env-dev', project_id: 'proj-1', name: 'Dev', is_active: true, created_at: '', updated_at: '' },
            ],
          }),
        ),
      )
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-dev' })
      const { queryClient } = renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} projectId="proj-1" />)
      await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())
      // env-local != env-dev, so the marker shows on Now
      expect(screen.getByText('From Local')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('tab', { name: 'Recorded' }))
      expect(screen.queryByText(/^From /)).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('tab', { name: 'Now' }))
      expect(screen.getByText('From Local')).toBeInTheDocument()
    })

    it('clicking Recorded falls back from Validation to Body and shows the recorded body', () => {
      seedHistoryTab(historyEntry())
      useExecutionStore.getState().setLastExecutedRequest(TAB_ID, OTHER_REQUEST)
      useExecutionStore.getState().setSuccess(TAB_ID, NEW_RESPONSE)
      renderWithProviders(<ResponseViewer tabId={TAB_ID} endpoint={ENDPOINT} />)
      fireEvent.click(screen.getByRole('tab', { name: /^Validation/ }))
      expect(screen.getByRole('tab', { name: /^Validation/ })).toHaveAttribute('aria-selected', 'true')
      fireEvent.click(screen.getByRole('tab', { name: 'Recorded' }))
      expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByText((c) => c.includes('yesterday'))).toBeInTheDocument()
      expect(screen.queryByText((c) => c.includes('today'))).not.toBeInTheDocument()
    })

    it('the switch is offered after a failed Send and Recorded still shows the old answer', () => {
      seedHistoryTab(historyEntry())
      useExecutionStore.getState().setLastExecutedRequest(TAB_ID, OTHER_REQUEST)
      useExecutionStore.getState().setSuccess(TAB_ID, NEW_RESPONSE)
      useExecutionStore.getState().setError(TAB_ID, 'Network down')
      render()
      expect(screen.getByText('Request Failed')).toBeInTheDocument()
      expect(screen.getByText('Network down')).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: 'Now' })).toHaveAttribute('aria-selected', 'true')
      fireEvent.click(screen.getByRole('tab', { name: 'Recorded' }))
      expect(screen.getByText((c) => c.includes('yesterday'))).toBeInTheDocument()
      expect(screen.queryByText((c) => c.includes('today'))).not.toBeInTheDocument()
    })

    it('no switch when the row recorded no response', () => {
      // A row that recorded no response (status 0) never shows the switch even after a second Send.
      seedHistoryTab(historyEntry({ status: 0, response: { status: 0, statusText: 'Failed to fetch', headers: {}, body: '', durationMs: 0 } }))
      useExecutionStore.getState().setLastExecutedRequest(TAB_ID, OTHER_REQUEST)
      render()
      expect(screen.queryByRole('tab', { name: 'Recorded' })).not.toBeInTheDocument()
      expect(screen.queryByRole('tab', { name: 'Now' })).not.toBeInTheDocument()

      // The guard that suppresses it is the same canCompare path that shows the switch for a
      // recorded response after a second Send — that positive case must still appear.
      act(() => {
        seedHistoryTab(historyEntry())
        useExecutionStore.getState().setLastExecutedRequest(TAB_ID, OTHER_REQUEST)
        useExecutionStore.getState().setSuccess(TAB_ID, NEW_RESPONSE)
      })
      expect(screen.getByRole('tab', { name: 'Now' })).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByRole('tab', { name: 'Recorded' })).toBeInTheDocument()
      expect(screen.getByLabelText('Response status code')).toHaveTextContent('201 Created')
      expect(screen.getByText((c) => c.includes('today'))).toBeInTheDocument()
    })

    it('a new Send returns to Now', () => {
      seedHistoryTab(historyEntry())
      useExecutionStore.getState().setLastExecutedRequest(TAB_ID, OTHER_REQUEST)
      useExecutionStore.getState().setSuccess(TAB_ID, NEW_RESPONSE)
      render()
      fireEvent.click(screen.getByRole('tab', { name: 'Recorded' }))
      expect(screen.getByRole('tab', { name: 'Recorded' })).toHaveAttribute('aria-selected', 'true')
      act(() => {
        useExecutionStore.getState().setLoading(TAB_ID)
        useExecutionStore.getState().setSuccess(TAB_ID, ok({ status: 202, statusText: 'Accepted' }))
      })
      expect(screen.getByRole('tab', { name: 'Now' })).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByLabelText('Response status code')).toHaveTextContent('202 Accepted')
    })
  })

  // ── Called URL row ─────────────────────────────────────────────────────────

  describe('called URL', () => {
    it('(a) shows the method and full called URL under the status row', () => {
      useExecutionStore.getState().setLastExecutedRequest(TAB_ID, { method: 'GET', url: 'https://dev.example.com/api/tasks?page=2', headers: {}, body: null })
      seedResponse(ok())
      render()
      const row = screen.getByTestId('called-url')
      expect(row).toHaveTextContent('https://dev.example.com/api/tasks?page=2')
      expect(row).toHaveAttribute('title', 'https://dev.example.com/api/tasks?page=2')
      expect(screen.getByText('GET')).toBeInTheDocument()
    })

    it('(b) masks a credential query parameter', () => {
      useExecutionStore.getState().setLastExecutedRequest(TAB_ID, { method: 'GET', url: 'https://x.test/a?api_key=SECRET&b=1', headers: {}, body: null }, { headers: [], query: ['api_key'] })
      seedResponse(ok())
      render()
      const row = screen.getByTestId('called-url')
      expect(row).toHaveTextContent('https://x.test/a?api_key=[redacted]&b=1')
      expect(row).toHaveAttribute('title', 'https://x.test/a?api_key=[redacted]&b=1')
      expect(document.body.textContent).not.toContain('SECRET')
    })

    it('(c) a later Send replaces the shown URL', async () => {
      useExecutionStore.getState().setLastExecutedRequest(TAB_ID, { method: 'GET', url: 'https://first.example.com/x', headers: {}, body: null })
      seedResponse(ok())
      render()
      expect(screen.getByTestId('called-url')).toHaveTextContent('https://first.example.com/x')

      act(() => {
        useExecutionStore.getState().setLoading(TAB_ID)
        useExecutionStore.getState().setLastExecutedRequest(TAB_ID, { method: 'GET', url: 'https://second.example.com/y', headers: {}, body: null })
        useExecutionStore.getState().setSuccess(TAB_ID, ok())
      })

      await waitFor(() => expect(screen.getByTestId('called-url')).toHaveTextContent('https://second.example.com/y'))
      expect(screen.queryByText('https://first.example.com/x')).not.toBeInTheDocument()
    })

    it('(f) masks a Secret variable value in the URL path and query', () => {
      useExecutionStore.getState().setLastExecutedRequest(
        TAB_ID,
        { method: 'GET', url: 'https://x.test/p/supersecretvalue?q=supersecretvalue', headers: {}, body: null },
        undefined,
        undefined,
        ['supersecretvalue'],
      )
      seedResponse(ok())
      render()
      const row = screen.getByTestId('called-url')
      expect(row).toHaveTextContent('https://x.test/p/[redacted]?q=[redacted]')
      expect(row).toHaveAttribute('title', 'https://x.test/p/[redacted]?q=[redacted]')
      expect(document.body.textContent).not.toContain('supersecretvalue')
    })

    it('(g) masks a variable that was switched to Secret after the Send, and only that one', async () => {
      server.use(
        http.get(`${API}/projects/proj-1/variables`, () =>
          HttpResponse.json({
            data: [
              { id: 'pv-1', project_id: 'proj-1', key: 'region', value: 'eu-west-restricted', is_secret: true, created_at: '', updated_at: '' },
              { id: 'pv-2', project_id: 'proj-1', key: 'stage', value: 'staging-visible', is_secret: false, created_at: '', updated_at: '' },
            ],
          }),
        ),
      )
      // Sent while neither variable was Secret: nothing was collected as a secret value.
      useExecutionStore.getState().setLastExecutedRequest(
        TAB_ID,
        { method: 'GET', url: 'https://x.test/eu-west-restricted/staging-visible', headers: {}, body: null },
        undefined,
        undefined,
        [],
        { region: 'eu-west-restricted', stage: 'staging-visible' },
      )
      seedResponse(ok())
      renderWithProviders(<ResponseViewer tabId={TAB_ID} projectId="proj-1" />)
      await waitFor(() => expect(screen.getByTestId('called-url')).toHaveTextContent('https://x.test/[redacted]/staging-visible'))
      expect(screen.getByTestId('called-url')).toHaveAttribute('title', 'https://x.test/[redacted]/staging-visible')
      expect(document.body.textContent).not.toContain('eu-west-restricted')
    })

    it('(h) a failed Send shows the called URL above the failure, masked; a block before dispatch shows none', () => {
      useExecutionStore.getState().setLastExecutedRequest(
        TAB_ID,
        { method: 'POST', url: 'https://x.test/p/supersecretvalue', headers: {}, body: null },
        undefined,
        undefined,
        ['supersecretvalue'],
      )
      useExecutionStore.getState().setError(TAB_ID, 'Could not resolve host', true)
      render()
      expect(screen.getByTestId('called-url')).toHaveTextContent('https://x.test/p/[redacted]')
      expect(screen.getByText('Request Failed')).toBeInTheDocument()
      expect(document.body.textContent).not.toContain('supersecretvalue')

      // The next error is a pre-flight block: the stored request is an earlier Send's, so no URL.
      act(() => { useExecutionStore.getState().setError(TAB_ID, 'Unresolved variable') })
      expect(screen.queryByTestId('called-url')).not.toBeInTheDocument()
    })

    it('(d) a saved Example response renders no Called URL element', () => {
      seedResponse(ok({ saved: true }))
      render()
      expect(screen.queryByTestId('called-url')).not.toBeInTheDocument()
    })

    it('(e) a response with no recorded sent request renders none', () => {
      seedResponse(ok())
      render()
      expect(screen.queryByTestId('called-url')).not.toBeInTheDocument()
    })
  })

  // ── One header row, the search icon and Add auth ──────────────────────────

  describe('the one header row', () => {
    it('holds the sections, status, size, view mode, the tree actions and the panel actions together', () => {
      seedResponse(ok({ headers: { 'content-type': 'application/json', 'x-a': '1' } }))
      renderWithProviders(<ResponseViewer tabId={TAB_ID} trailingActions={<button>Panel action</button>} />)
      const row = screen.getByLabelText('Response status code').closest('.h-8') as HTMLElement
      for (const name of ['Body', 'Headers (2)', /raw/i, /pretty/i]) {
        expect(within(row).getByRole('tab', { name })).toBeInTheDocument()
      }
      expect(within(row).getByLabelText('Response size')).toBeInTheDocument()
      for (const name of ['Search response', 'Expand all', 'Collapse all', 'Copy response body', 'Panel action']) {
        expect(within(row).getByRole('button', { name })).toBeInTheDocument()
      }
    })

    it('keeps the panel actions in a slim row when there is no response yet', () => {
      renderWithProviders(<ResponseViewer tabId={TAB_ID} trailingActions={<button>Panel action</button>} />)
      expect(screen.getByRole('button', { name: 'Panel action' })).toBeInTheDocument()
    })
  })

  describe('body search', () => {
    it('is closed until the search icon opens it, and Esc closes it', async () => {
      const user = userEvent.setup()
      seedResponse(ok())
      render()
      expect(screen.queryByLabelText('Search response body')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Search response' }))
      expect(screen.getByLabelText('Search response body')).toHaveFocus()

      await user.keyboard('{Escape}')
      expect(screen.queryByLabelText('Search response body')).not.toBeInTheDocument()
    })

    it('Ctrl+F opens it while focus is inside the response, and leaves the browser find alone elsewhere', async () => {
      const user = userEvent.setup()
      seedResponse(ok())
      render()

      // Focus elsewhere: the key event never reaches the response, so nothing is cancelled or opened.
      const outside = fireEvent.keyDown(document.body, { key: 'f', ctrlKey: true })
      expect(outside).toBe(true)
      expect(screen.queryByLabelText('Search response body')).not.toBeInTheDocument()

      screen.getByRole('tab', { name: 'Body' }).focus()
      await user.keyboard('{Control>}f{/Control}')
      expect(screen.getByLabelText('Search response body')).toBeInTheDocument()
    })

    it('Ctrl+F focuses the box again when it is already open, and closing returns focus to the search icon', async () => {
      const user = userEvent.setup()
      seedResponse(ok())
      render()
      await user.click(screen.getByRole('button', { name: 'Search response' }))
      const box = screen.getByLabelText('Search response body')
      expect(box).toHaveFocus()

      screen.getByRole('tab', { name: 'Body' }).focus()
      expect(box).not.toHaveFocus()
      await user.keyboard('{Control>}f{/Control}')
      expect(screen.getByLabelText('Search response body')).toHaveFocus()

      await user.keyboard('{Escape}')
      expect(screen.getByRole('button', { name: 'Search response' })).toHaveFocus()

      await user.click(screen.getByRole('button', { name: 'Search response' }))
      await user.click(screen.getByRole('button', { name: 'Close search' }))
      expect(screen.getByRole('button', { name: 'Search response' })).toHaveFocus()
    })

    it('has the search icon in Raw mode, and Ctrl+F opens the box', async () => {
      const user = userEvent.setup()
      seedResponse(ok())
      render()
      await user.click(screen.getByRole('tab', { name: /raw/i }))
      expect(screen.getByRole('button', { name: 'Search response' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Expand all' })).not.toBeInTheDocument()

      screen.getByRole('tab', { name: 'Body' }).focus()
      await user.keyboard('{Control>}f{/Control}')
      expect(screen.getByLabelText('Search response body')).toBeInTheDocument()
    })
  })

  describe('Add auth', () => {
    it('shows beside a 401 status when the panel offers it, and calls it', async () => {
      const user = userEvent.setup()
      const onAddAuth = vi.fn()
      seedResponse(ok({ status: 401, statusText: 'Unauthorized' }))
      renderWithProviders(<ResponseViewer tabId={TAB_ID} onAddAuth={onAddAuth} trailingActions={<button>Get new token</button>} />)
      await user.click(screen.getByRole('button', { name: 'Add auth' }))
      expect(onAddAuth).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('button', { name: 'Get new token' })).toBeInTheDocument()
    })

    it('does not show on other statuses', () => {
      seedResponse(ok())
      renderWithProviders(<ResponseViewer tabId={TAB_ID} onAddAuth={() => {}} />)
      expect(screen.queryByRole('button', { name: 'Add auth' })).not.toBeInTheDocument()
    })
  })
})
