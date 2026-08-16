import { describe, expect, it, beforeEach, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser } from '@/test/handlers'
import { useJournalStore, resetJournalStore } from '@/stores/journalStore'
import { RequestJournal } from './RequestJournal'

const API = 'http://localhost:8000/api'
const ENDPOINT_ID = '01JRTEST000000ENDP0000001'

interface EntryOverrides {
  response_body?: string | null
}

function mockServerHistory(overrides: EntryOverrides = {}) {
  server.use(
    http.get(`${API}/endpoints/:endpointId/history`, () =>
      HttpResponse.json({
        data: [{
          id: 'hist-1',
          endpoint_id: ENDPOINT_ID,
          method: 'POST',
          url: 'http://localhost:8000/api/auth/login',
          request_headers: { 'Content-Type': 'application/json' },
          request_body: '{"email":"a@b.com","password":"secret"}',
          response_status_code: 200,
          response_headers: {},
          response_body: overrides.response_body === undefined ? '{"token":"abc"}' : overrides.response_body,
          duration_ms: 55,
          created_at: '2025-01-01T12:00:00.000000Z',
        }],
      }),
    ),
  )
}

describe('JournalRow — Save as Example', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('shows Save as Example button in expanded row when endpointId is provided', async () => {
    mockServerHistory()
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.getByTitle('Save as Example')).toBeInTheDocument()
  })

  it('does not show Save as Example button when endpointId is not provided', async () => {
    const user = userEvent.setup()
    resetJournalStore()
    useJournalStore.getState().addEntry({
      id: crypto.randomUUID(),
      endpointName: null,
      endpointId: null,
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
      response: { status: 200, statusText: 'OK', headers: {}, body: '{"token":"abc"}', durationMs: 55 },
    })

    renderWithProviders(<RequestJournal standalone />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.queryByTitle('Save as Example')).not.toBeInTheDocument()
  })

  it('opens the Save as Example dialog when the button is clicked', async () => {
    mockServerHistory()
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)
    await user.click(screen.getByTitle('Save as Example'))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Example name')).toBeInTheDocument()
  })

  it('shows a Copy button in the Response section header of expanded row', async () => {
    mockServerHistory()
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.getByTitle('Copy response body')).toBeInTheDocument()
  })

  it('copies the response body to clipboard when Copy is clicked', async () => {
    mockServerHistory()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)

    await user.click(screen.getByTitle('Copy response body'))

    expect(writeText).toHaveBeenCalledWith('{"token":"abc"}')

    writeText.mockRestore()
  })

  it('does not show Copy button when response body is empty', async () => {
    mockServerHistory({ response_body: '' })
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.queryByTitle('Copy response body')).not.toBeInTheDocument()
  })

  it('closes the dialog without saving when Cancel is clicked', async () => {
    mockServerHistory()
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)
    await user.click(screen.getByTitle('Save as Example'))

    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
