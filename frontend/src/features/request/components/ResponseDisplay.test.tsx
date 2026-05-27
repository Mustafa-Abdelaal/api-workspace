import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore } from '@/lib/store'
import { ResponseDisplay } from './ResponseDisplay'
import type { ResponseResult } from '@/types/request'

const TAB_ID = 'response-display-test-tab'

function seedResult(result: ResponseResult | null) {
  useUIStore.setState({ responseResults: { [TAB_ID]: result } })
}

function renderDisplay() {
  return renderWithProviders(<ResponseDisplay tabId={TAB_ID} />)
}

describe('ResponseDisplay', () => {
  beforeEach(() => {
    useUIStore.setState({ requestDrafts: {}, responseResults: {} })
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

  // ── Status code display ────────────────────────────────────────────────────

  it('renders "200 OK" for a successful response', () => {
    seedResult({ status: 200, statusText: 'OK', headers: {}, body: '{"data":[]}', durationMs: 42 })
    renderDisplay()
    expect(screen.getByLabelText('Response status')).toHaveTextContent('200 OK')
  })

  it('renders "404 Not Found" for a 404', () => {
    seedResult({ status: 404, statusText: 'Not Found', headers: {}, body: '', durationMs: 10 })
    renderDisplay()
    expect(screen.getByLabelText('Response status')).toHaveTextContent('404 Not Found')
  })

  it('renders "Error <message>" for a network failure (status 0)', () => {
    seedResult({ status: 0, statusText: 'Failed to fetch', headers: {}, body: '', durationMs: 5 })
    renderDisplay()
    expect(screen.getByLabelText('Response status')).toHaveTextContent('Error Failed to fetch')
  })

  // ── Status colour semantics ────────────────────────────────────────────────

  it('applies green colour class for 2xx status', () => {
    seedResult({ status: 201, statusText: 'Created', headers: {}, body: '', durationMs: 30 })
    renderDisplay()
    expect(screen.getByLabelText('Response status')).toHaveClass('text-green-400')
  })

  it('applies yellow colour class for 4xx status', () => {
    seedResult({ status: 422, statusText: 'Unprocessable', headers: {}, body: '', durationMs: 30 })
    renderDisplay()
    expect(screen.getByLabelText('Response status')).toHaveClass('text-yellow-400')
  })

  it('applies red colour class for 5xx status', () => {
    seedResult({ status: 500, statusText: 'Internal Server Error', headers: {}, body: '', durationMs: 30 })
    renderDisplay()
    expect(screen.getByLabelText('Response status')).toHaveClass('text-red-400')
  })

  it('applies blue colour class for 3xx status', () => {
    seedResult({ status: 301, statusText: 'Moved Permanently', headers: {}, body: '', durationMs: 10 })
    renderDisplay()
    expect(screen.getByLabelText('Response status')).toHaveClass('text-blue-400')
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

    // Simulate a completed request by updating the Zustand store directly.
    // If the component used a snapshot read instead of a live subscription,
    // the idle placeholder would remain and this assertion would fail.
    useUIStore.setState({
      responseResults: {
        [TAB_ID]: {
          status: 201,
          statusText: 'Created',
          headers: {},
          body: '{"id":"new-resource"}',
          durationMs: 55,
        },
      },
    })

    await waitFor(() =>
      expect(screen.getByLabelText('Response status')).toHaveTextContent('201 Created'),
    )
    expect(screen.queryByText('Send a request to see the response.')).not.toBeInTheDocument()
  })
})
