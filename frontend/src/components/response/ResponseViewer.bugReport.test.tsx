import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockUser } from '@/test/handlers'
import { BROWSER_CONNECT_FAILED_MESSAGE } from '@/lib/requestDispatcher'
import { ResponseViewer } from './ResponseViewer'
import type { ExecutionRequest, ExecutionResponse } from '@/types/execution'

const TAB_ID = 'rv-bug-report-tab'

const REQUEST: ExecutionRequest = {
  method: 'GET',
  url: 'https://api.test/orders?api_key=query-secret-1234',
  headers: { Authorization: 'Bearer sent-token-5678', 'X-Tenant': 'tenant-secret-9999' },
  body: null,
}

const RESPONSE: ExecutionResponse = {
  status: 403,
  statusText: 'Forbidden',
  headers: { 'content-type': 'application/json' },
  body: '{"access_token":"returned-token-4321","echo":"sent-token-5678"}',
  durationMs: 40,
}

const SECRETS = ['query-secret-1234', 'sent-token-5678', 'tenant-secret-9999', 'returned-token-4321']

function send() {
  useExecutionStore.getState().setLastExecutedRequest(TAB_ID, REQUEST, { headers: [], query: [] }, [], [], {}, {
    environmentName: 'Staging',
    headerSecrets: ['tenant-secret-9999'],
    variables: {},
  })
}

// fireEvent, not userEvent: userEvent.setup() swaps in its own clipboard stub.
async function copyReport(): Promise<string> {
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Copy bug report' }))
  })
  const report = writeText.mock.calls[0][0]
  writeText.mockRestore()
  return report
}

describe('ResponseViewer — Copy bug report', () => {
  beforeEach(() => {
    resetExecutionStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('copies the sent response as a report with no credential value, and says so', async () => {
    send()
    useExecutionStore.getState().setSuccess(TAB_ID, RESPONSE)
    renderWithProviders(<ResponseViewer tabId={TAB_ID} />)

    const report = await copyReport()

    expect(report).toContain('## GET /orders: 403 Forbidden')
    expect(report).toContain('- **Environment:** Staging')
    for (const secret of SECRETS) expect(report).not.toContain(secret)
    expect(screen.getByText('Bug report copied')).toBeInTheDocument()
  })

  it('offers the report for a Send that got no answer, with its environment', async () => {
    send()
    useExecutionStore.getState().setError(TAB_ID, BROWSER_CONNECT_FAILED_MESSAGE, true)
    renderWithProviders(<ResponseViewer tabId={TAB_ID} />)

    const report = await copyReport()

    expect(report).toContain('## GET /orders: No response')
    expect(report).toContain('- **Environment:** Staging')
    expect(report).toContain(`No response arrived: ${BROWSER_CONNECT_FAILED_MESSAGE}`)
    for (const secret of SECRETS) expect(report).not.toContain(secret)
  })

  it('offers it on a History row, with the row time and no environment claimed', async () => {
    const execution = useExecutionStore.getState()
    execution.setRecordedEntry(TAB_ID, {
      id: 'h1', endpointName: null, endpointId: null, method: 'GET', url: REQUEST.url, status: 403,
      durationMs: 40, timestamp: '2026-11-01T10:00:00Z', request: REQUEST, response: RESPONSE,
    })
    execution.setSuccess(TAB_ID, RESPONSE)
    execution.setLastExecutedRequest(TAB_ID, REQUEST)
    renderWithProviders(<ResponseViewer tabId={TAB_ID} />)

    const report = await copyReport()

    expect(report).toContain('- **Environment:** not recorded')
    expect(report).toContain('- **Sent at:** 2026-11-01T10:00:00Z')
    expect(report).not.toContain('returned-token-4321')
    expect(report).not.toContain('sent-token-5678')
  })

  it('is not offered for a saved Example response or an error before anything was sent', () => {
    useExecutionStore.getState().setSuccess(TAB_ID, { ...RESPONSE, saved: true })
    const { unmount } = renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
    expect(screen.queryByRole('button', { name: 'Copy bug report' })).not.toBeInTheDocument()
    unmount()

    send()
    useExecutionStore.getState().setError(TAB_ID, 'Choose the file again')
    renderWithProviders(<ResponseViewer tabId={TAB_ID} />)
    expect(screen.queryByRole('button', { name: 'Copy bug report' })).not.toBeInTheDocument()
  })
})
