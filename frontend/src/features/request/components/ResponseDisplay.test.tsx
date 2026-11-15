import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore } from '@/lib/store'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { ResponseDisplay } from './ResponseDisplay'
import { BROWSER_CONNECT_FAILED_MESSAGE } from '@/lib/requestDispatcher'
import type { ExecutionResponse } from '@/types/execution'

const TAB_ID = 'response-display-test-tab'

function seedResult(result: ExecutionResponse | null) {
  if (result) {
    useExecutionStore.setState({ tabs: { [TAB_ID]: { status: 'success', response: result, error: null, lastExecutedRequest: null } } })
  }
}

function renderDisplay() {
  return renderWithProviders(<ResponseDisplay tabId={TAB_ID} />)
}

describe('ResponseDisplay', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
  })

  // ── Idle / no result ───────────────────────────────────────────────────────

  it('shows the idle placeholder when no result exists', () => {
    // No result seeded — responseResults is empty
    renderDisplay()
    expect(screen.getByText('Send a request to see the response.')).toBeInTheDocument()
  })

  it('shows the idle placeholder when the result is null', () => {
    seedResult(null)
    renderDisplay()
    expect(screen.getByText('Send a request to see the response.')).toBeInTheDocument()
  })

  it('a browser connection failure shows the two causes', () => {
    useExecutionStore.getState().setError(TAB_ID, BROWSER_CONNECT_FAILED_MESSAGE)
    renderDisplay()
    expect(screen.getByText('Could not connect')).toBeInTheDocument()
    expect(screen.getByText('Server unreachable')).toBeInTheDocument()
    expect(screen.queryByText('Network Error')).not.toBeInTheDocument()
  })

  // ── Status code display ────────────────────────────────────────────────────

  it('renders "200 OK" for a successful response', () => {
    seedResult({ status: 200, statusText: 'OK', headers: {}, body: '{"data":[]}', durationMs: 42 })
    renderDisplay()
    expect(screen.getByLabelText('Response status code')).toHaveTextContent('200 OK')
  })

  it('renders "404 Not Found" for a 404', () => {
    seedResult({ status: 404, statusText: 'Not Found', headers: {}, body: '', durationMs: 10 })
    renderDisplay()
    expect(screen.getByLabelText('Response status code')).toHaveTextContent('404 Not Found')
  })

  it('renders "Error <message>" for a network failure (status 0)', () => {
    seedResult({ status: 0, statusText: 'Failed to fetch', headers: {}, body: '', durationMs: 5 })
    renderDisplay()
    expect(screen.getByLabelText('Response status code')).toHaveTextContent('Error Failed to fetch')
  })

  // ── Status colour semantics ────────────────────────────────────────────────

  it('applies green colour class for 2xx status', () => {
    seedResult({ status: 201, statusText: 'Created', headers: {}, body: '', durationMs: 30 })
    renderDisplay()
    expect(screen.getByLabelText('Response status code')).toHaveClass('text-green-700')
  })

  it('applies yellow colour class for 4xx status', () => {
    seedResult({ status: 422, statusText: 'Unprocessable', headers: {}, body: '', durationMs: 30 })
    renderDisplay()
    expect(screen.getByLabelText('Response status code')).toHaveClass('text-yellow-700')
  })

  it('applies red colour class for 5xx status', () => {
    seedResult({ status: 500, statusText: 'Internal Server Error', headers: {}, body: '', durationMs: 30 })
    renderDisplay()
    expect(screen.getByLabelText('Response status code')).toHaveClass('text-red-700')
  })

  it('applies blue colour class for 3xx status', () => {
    seedResult({ status: 301, statusText: 'Moved Permanently', headers: {}, body: '', durationMs: 10 })
    renderDisplay()
    expect(screen.getByLabelText('Response status code')).toHaveClass('text-blue-700')
  })

  // ── Timing display ─────────────────────────────────────────────────────────

  it('renders the timing in milliseconds', () => {
    seedResult({ status: 200, statusText: 'OK', headers: {}, body: '{}', durationMs: 137 })
    renderDisplay()
    expect(screen.getByLabelText('Response time')).toHaveTextContent('137 ms')
  })

  // ── Body rendering ────────────────────────────────────────────────────────

  it('renders the response body verbatim in a pre block', () => {
    const body = '{"users":[{"id":1}]}'
    seedResult({ status: 200, statusText: 'OK', headers: {}, body, durationMs: 50 })
    renderDisplay()
    expect(screen.getByText(body)).toBeInTheDocument()
  })

  it('shows "(empty response)" when body is an empty string', () => {
    seedResult({ status: 204, statusText: 'No Content', headers: {}, body: '', durationMs: 20 })
    renderDisplay()
    expect(screen.getByText('(empty response)')).toBeInTheDocument()
  })

  // ── Zustand live-subscription regression guard ─────────────────────────────
  //
  // ResponseDisplay reads responseResults[tabId] via a live Zustand subscription.
  // This test fails if the component ever switches to a one-time snapshot read
  // (e.g., reading the store value once outside of the selector and caching it),
  // because the display would not update when the store changes.

  it('updates the display reactively when responseResults changes in the store', async () => {
    // Start with no result — idle placeholder should be visible
    renderDisplay()
    expect(screen.getByText('Send a request to see the response.')).toBeInTheDocument()

    // Simulate a completed request by updating the execution store directly.
    // If the component used a snapshot read instead of a live subscription,
    // the idle placeholder would remain and this assertion would fail.
    useExecutionStore.setState({
      tabs: {
        [TAB_ID]: {
          status: 'success',
          response: { status: 201, statusText: 'Created', headers: {}, body: '{"id":"new-resource"}', durationMs: 55 },
          error: null,
          lastExecutedRequest: null,
        },
      },
    })

    await waitFor(() =>
      expect(screen.getByLabelText('Response status code')).toHaveTextContent('201 Created'),
    )
    expect(screen.queryByText('Send a request to see the response.')).not.toBeInTheDocument()
  })
})

// ── Dual-mode viewer ───────────────────────────────────────────────────────────

describe('ResponseDisplay — dual-mode viewer', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
  })

  it('defaults to Raw mode and shows the body in a pre block', () => {
    seedResult({ status: 200, statusText: 'OK', headers: {}, body: '{"ok":true}', durationMs: 10 })
    renderDisplay()
    expect(screen.getByRole('tab', { name: 'raw' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'pretty' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByText('{"ok":true}')).toBeInTheDocument()
  })

  it('switches to Pretty mode and renders the JSON tree', async () => {
    const user = userEvent.setup()
    seedResult({ status: 200, statusText: 'OK', headers: {}, body: '{"name":"Alice","age":30}', durationMs: 12 })
    renderDisplay()

    await user.click(screen.getByRole('tab', { name: 'pretty' }))

    expect(screen.getByRole('tab', { name: 'pretty' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('Response tree')).toBeInTheDocument()
    expect(screen.getByText('Alice')).toBeInTheDocument()
    expect(screen.getByText('30')).toBeInTheDocument()
  })

  it('switches back from Pretty to Raw mode', async () => {
    const user = userEvent.setup()
    seedResult({ status: 200, statusText: 'OK', headers: {}, body: '{"x":1}', durationMs: 5 })
    renderDisplay()

    await user.click(screen.getByRole('tab', { name: 'pretty' }))
    expect(screen.getByLabelText('Response tree')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'raw' }))
    expect(screen.queryByLabelText('Response tree')).not.toBeInTheDocument()
    expect(screen.getByText('{"x":1}')).toBeInTheDocument()
  })

  it('shows parse-error label and raw block in Pretty mode for non-JSON body', async () => {
    const user = userEvent.setup()
    seedResult({ status: 200, statusText: 'OK', headers: {}, body: 'not valid json', durationMs: 8 })
    renderDisplay()

    await user.click(screen.getByRole('tab', { name: 'pretty' }))

    expect(screen.getByText('Could not parse response as JSON')).toBeInTheDocument()
    expect(screen.getByText('not valid json')).toBeInTheDocument()
    expect(screen.queryByLabelText('Response tree')).not.toBeInTheDocument()
  })

  it('shows "(empty response)" in Pretty mode when body is empty', async () => {
    const user = userEvent.setup()
    seedResult({ status: 204, statusText: 'No Content', headers: {}, body: '', durationMs: 6 })
    renderDisplay()

    await user.click(screen.getByRole('tab', { name: 'pretty' }))

    expect(screen.getByText('(empty response)')).toBeInTheDocument()
    expect(screen.queryByLabelText('Response tree')).not.toBeInTheDocument()
  })

  it('expands and collapses a nested object node in the tree', async () => {
    const user = userEvent.setup()
    seedResult({
      status: 200,
      statusText: 'OK',
      headers: {},
      body: '{"user":{"id":1,"name":"Bob"}}',
      durationMs: 15,
    })
    renderDisplay()

    await user.click(screen.getByRole('tab', { name: 'pretty' }))

    // The nested "user" object starts expanded (depth 1 < 2)
    expect(screen.getByText('Bob')).toBeInTheDocument()

    // Each toggle names its own node (the root is "response") and reports its state.
    expect(screen.getByRole('button', { name: 'Collapse response' })).toHaveAttribute('aria-expanded', 'true')
    await user.click(screen.getByRole('button', { name: 'Collapse user' }))

    expect(screen.queryByText('Bob')).not.toBeInTheDocument()
    expect(screen.getByText('{…}')).toBeInTheDocument()

    // Expand again
    const expandUser = screen.getByRole('button', { name: 'Expand user (2 fields)' })
    expect(expandUser).toHaveAttribute('aria-expanded', 'false')
    await user.click(expandUser)
    expect(screen.getByText('Bob')).toBeInTheDocument()
  })
})
