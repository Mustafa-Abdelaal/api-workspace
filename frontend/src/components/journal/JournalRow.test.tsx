import { describe, expect, it, beforeEach, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser } from '@/test/handlers'
import { useJournalStore, resetJournalStore } from '@/stores/journalStore'
import { RequestJournal } from './RequestJournal'
import { playEffect } from '@/lib/sakuga'

vi.mock('@/lib/sakuga', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sakuga')>()),
  playEffect: vi.fn(() => Promise.resolve()),
}))

const API = 'http://localhost:8000/api'
const ENDPOINT_ID = '01JRTEST000000ENDP0000001'

interface EntryOverrides {
  response_body?: string | null
  auth_login_name?: string | null
}

function mockServerHistory(overrides: EntryOverrides = {}) {
  server.use(
    http.get(`${API}/endpoints/:endpointId/history`, () =>
      HttpResponse.json({
        data: [{
          id: 'hist-1',
          endpoint_id: ENDPOINT_ID,
          kind: 'request',
          method: 'POST',
          url: 'http://localhost:8000/api/auth/login',
          request_headers: { 'Content-Type': 'application/json' },
          request_body: '{"email":"a@b.com","password":"secret"}',
          response_status_code: 200,
          response_headers: {},
          response_body: overrides.response_body === undefined ? '{"token":"abc"}' : overrides.response_body,
          duration_ms: 55,
          auth_login_name: overrides.auth_login_name ?? null,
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

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} onOpenInTab={vi.fn()} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.getByTitle('Save as Example')).toBeInTheDocument()
  })

  it("masks the endpoint's API-key credential when an older, unmasked entry is saved as an Example", async () => {
    const user = userEvent.setup()
    let capturedBody: Record<string, unknown> | null = null
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({
          data: [{
            id: 'hist-old', endpoint_id: ENDPOINT_ID, kind: 'request', method: 'GET', url: 'http://localhost:8000/api/users',
            request_headers: { 'X-Key': 'real-key' }, request_body: null, response_status_code: 200,
            response_headers: {}, response_body: '{}', duration_ms: 5, created_at: '2025-01-01T12:00:00.000000Z',
          }],
        })),
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { id: '01NEWEXAMPLE0000000000000B', endpoint_id: ENDPOINT_ID, name: 'Old', request_method: 'GET', request_url: null, request_headers: null, request_query_params: null, request_body: null, response_status_code: 200, response_body: null, contract_snapshot: null, order: 0, created_at: '', updated_at: '' } }, { status: 201 })
      }),
    )

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} credentialKeys={{ headers: ['X-Key'], query: [] }} onOpenInTab={vi.fn()} />)
    await user.click(await screen.findByRole('button', { expanded: false }))
    await user.click(screen.getByTitle('Save as Example'))
    await user.type(screen.getByLabelText('Example name'), 'Old')
    await user.click(screen.getByRole('button', { name: 'Save example' }))

    await vi.waitFor(() => expect(capturedBody).not.toBeNull())
    expect(capturedBody).toMatchObject({ request_headers: { 'X-Key': '[redacted]' } })
    expect(JSON.stringify(capturedBody)).not.toContain('real-key')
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

    renderWithProviders(<RequestJournal standalone onOpenInTab={vi.fn()} />)

    const rowButton = screen.getByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.queryByTitle('Save as Example')).not.toBeInTheDocument()
  })

  it('opens the Save as Example dialog when the button is clicked', async () => {
    mockServerHistory()
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} onOpenInTab={vi.fn()} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)
    await user.click(screen.getByTitle('Save as Example'))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Example name')).toBeInTheDocument()
  })

  it('shows a Copy button in the Response section header of expanded row', async () => {
    mockServerHistory()
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} onOpenInTab={vi.fn()} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.getByTitle('Copy response body')).toBeInTheDocument()
  })

  it('copies the response body to clipboard when Copy is clicked', async () => {
    mockServerHistory()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} onOpenInTab={vi.fn()} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)

    await user.click(screen.getByTitle('Copy response body'))

    expect(writeText).toHaveBeenCalledWith('{"token":"abc"}')
    expect(playEffect).toHaveBeenCalledWith(screen.getByTitle('Copy response body'), 'copy-pop')

    writeText.mockRestore()
  })

  it('does not show Copy button when response body is empty', async () => {
    mockServerHistory({ response_body: '' })
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} onOpenInTab={vi.fn()} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.queryByTitle('Copy response body')).not.toBeInTheDocument()
  })

  it('closes the dialog without saving when Cancel is clicked', async () => {
    mockServerHistory()
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} onOpenInTab={vi.fn()} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)
    await user.click(screen.getByTitle('Save as Example'))

    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('JournalRow — Open in new tab', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('shows Open in new tab button when expanded and calls onOpenInTab once with the entry', async () => {
    mockServerHistory()
    const onOpenInTab = vi.fn()
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} onOpenInTab={onOpenInTab} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)

    const openInTabButton = screen.getByTitle('Open this request and its response in a new tab, without sending it')
    expect(openInTabButton).toBeInTheDocument()

    await user.click(openInTabButton)

    expect(onOpenInTab).toHaveBeenCalledTimes(1)
    expect(onOpenInTab).toHaveBeenCalledWith(expect.objectContaining({ id: 'hist-1' }))
  })

  it('does not show Open in new tab button for an oauth2_token row', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({
          data: [{
            id: 'hist-token', endpoint_id: ENDPOINT_ID, kind: 'oauth2_token', method: 'POST', url: 'https://auth.test/token',
            request_headers: { Authorization: '[redacted]' }, request_body: 'grant_type=client_credentials', response_status_code: 200,
            response_headers: {}, response_body: '{"access_token":"[redacted]"}', duration_ms: 5, created_at: '2025-01-01T12:00:00.000000Z',
          }],
        }),
      ),
    )
    const onOpenInTab = vi.fn()
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} onOpenInTab={onOpenInTab} />)

    expect(await screen.findByText('Token request')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { expanded: false }))

    expect(screen.queryByTitle('Open this request and its response in a new tab, without sending it')).not.toBeInTheDocument()
  })

  it('does not show Open in new tab button when onOpenInTab prop is not provided', async () => {
    mockServerHistory()
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.queryByTitle('Open this request and its response in a new tab, without sending it')).not.toBeInTheDocument()
  })
})

describe('JournalRow — OAuth2 token request', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('labels a token row and offers neither Load into Run nor Save as Example', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({
          data: [{
            id: 'hist-token', endpoint_id: ENDPOINT_ID, kind: 'oauth2_token', method: 'POST', url: 'https://auth.test/token',
            request_headers: { Authorization: '[redacted]' }, request_body: 'grant_type=client_credentials', response_status_code: 200,
            response_headers: {}, response_body: '{"access_token":"[redacted]"}', duration_ms: 5, created_at: '2025-01-01T12:00:00.000000Z',
          }],
        }),
      ),
    )
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} onLoadIntoRun={vi.fn()} />)

    expect(await screen.findByText('Token request')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { expanded: false }))

    expect(screen.queryByTitle('Save as Example')).not.toBeInTheDocument()
    expect(screen.queryByTitle("Copy this request's values into the endpoint's Run tab, replacing what is there")).not.toBeInTheDocument()
  })
})

describe('JournalRow — login name (ADR 039 §8)', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('names the login a request was sent with on its row', async () => {
    mockServerHistory({ auth_login_name: 'Seller' })
    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    expect(await screen.findByText('Seller')).toBeInTheDocument()
    expect(screen.getByTitle('Sent with the login Seller')).toBeInTheDocument()
  })

  it('shows no login for a row saved before logins were recorded', async () => {
    mockServerHistory()
    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    await screen.findByText('http://localhost:8000/api/auth/login')
    expect(screen.queryByTitle(/Sent with the login/)).not.toBeInTheDocument()
  })
})

describe('JournalRow — fill (History view)', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('collapses the request to one line with the header count and keeps both actions', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({
          data: [{
            id: 'hist-fill', endpoint_id: ENDPOINT_ID, kind: 'request', method: 'POST',
            url: 'http://localhost:8000/api/auth/login',
            request_headers: { 'Content-Type': 'application/json', 'X-Key': 'secret' },
            request_body: '{"email":"a@b.com"}', response_status_code: 200,
            response_headers: {}, response_body: '{"token":"abc"}', duration_ms: 55,
            created_at: '2025-01-01T12:00:00.000000Z',
          }],
        }),
      ),
    )
    const onOpenInTab = vi.fn()
    const onLoadIntoRun = vi.fn()
    const user = userEvent.setup()

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} onOpenInTab={onOpenInTab} onLoadIntoRun={onLoadIntoRun} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)

    expect(screen.queryByText('Content-Type')).not.toBeInTheDocument()
    expect(screen.getByText((_, el) => el?.textContent?.replace(/\s+/g, ' ').trim() === 'Request · 2 headers')).toBeInTheDocument()
    expect(screen.getByTitle('Open this request and its response in a new tab, without sending it')).toBeInTheDocument()
    expect(screen.getByTitle("Copy this request's values into the endpoint's Run tab, replacing what is there")).toBeInTheDocument()

    await user.click(screen.getByText((_, el) => el?.textContent?.replace(/\s+/g, ' ').trim() === 'Request · 2 headers'))
    expect(screen.getByText('Content-Type')).toBeInTheDocument()
  })

  it('grows the opened row and reads the response as a tree', async () => {
    mockServerHistory()
    const user = userEvent.setup()

    const { container } = renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)

    const rowButton = await screen.findByRole('button', { expanded: false })
    await user.click(rowButton)

    const tree = screen.getByLabelText('Response tree')
    expect(tree).toBeInTheDocument()
    expect(container.querySelector('.min-h-80')).toBeInTheDocument()
    // Every box between the row and the tree must stretch and be allowed to shrink,
    // or the tree keeps its content height and spills over the rows below.
    const stretching = (el: Element | null) => !!el?.classList.contains('flex-1') && el.classList.contains('min-h-0')
    // The wrapper holding the status line and the tree is the link that was once missing.
    let wrapper: Element | null = tree
    while (wrapper && !wrapper.classList.contains('mt-1')) wrapper = wrapper.parentElement
    expect(wrapper).not.toBeNull()
    expect(stretching(wrapper)).toBe(true)
    expect(stretching(wrapper?.parentElement ?? null)).toBe(true)
  })

  it('says "1 header" for a request with one header', async () => {
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({
          data: [{
            id: 'hist-one', endpoint_id: ENDPOINT_ID, kind: 'request', method: 'GET',
            url: 'http://localhost:8000/api/x',
            request_headers: { Authorization: 'Bearer t' },
            request_body: null, response_status_code: 200,
            response_headers: {}, response_body: '{"ok":true}', duration_ms: 5,
            created_at: '2025-01-01T12:00:00.000000Z',
          }],
        }),
      ),
    )
    const user = userEvent.setup()
    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} />)
    await user.click(await screen.findByRole('button', { expanded: false }))
    expect(screen.getByRole('button', { name: 'Request · 1 header' })).toBeInTheDocument()
  })
})

describe('JournalRow — without fill keeps the request open', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetJournalStore()
  })

  it('shows the request block immediately after expanding', async () => {
    useJournalStore.getState().addEntry({
      id: crypto.randomUUID(),
      endpointName: null,
      endpointId: null,
      method: 'POST',
      url: 'http://localhost:8000/api/auth/login',
      status: 200,
      durationMs: 55,
      timestamp: new Date('2025-01-01T12:00:00Z').toISOString(),
      request: { method: 'POST', url: 'http://localhost:8000/api/auth/login', headers: { 'Content-Type': 'application/json' }, body: '{"email":"a@b.com"}' },
      response: { status: 200, statusText: 'OK', headers: {}, body: '{"token":"abc"}', durationMs: 55 },
    })
    const user = userEvent.setup()
    renderWithProviders(<RequestJournal standalone={false} />)

    await user.click(screen.getByRole('button', { name: 'Toggle history' }))
    await user.click(screen.getByRole('button', { expanded: false }))

    expect(screen.getByText('Content-Type')).toBeInTheDocument()
  })
})

describe('JournalRow — Form-data send', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('shows the fields as name/value rows and a file as its name, not as JSON', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({
          data: [{
            id: 'hist-form', endpoint_id: ENDPOINT_ID, kind: 'request', method: 'POST', url: 'http://localhost:8000/api/avatars',
            request_headers: {},
            request_body: JSON.stringify([
              { key: 'title', type: 'text', value: 'Hello' },
              { key: 'avatar', type: 'file', file_name: 'me.png', size: 12 },
            ]),
            response_status_code: 201, response_headers: {}, response_body: '{}', duration_ms: 5, created_at: '2025-01-01T12:00:00.000000Z',
          }],
        })),
    )

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} onOpenInTab={vi.fn()} />)
    await user.click(await screen.findByRole('button', { expanded: false }))
    await user.click(screen.getByRole('button', { name: 'Request' }))

    const table = screen.getByRole('table', { name: 'Request body fields' })
    expect(within(table).getByText('title')).toBeInTheDocument()
    expect(within(table).getByText('Hello')).toBeInTheDocument()
    expect(within(table).getByText('avatar')).toBeInTheDocument()
    expect(within(table).getByText('me.png')).toBeInTheDocument()
    expect(screen.queryByText(/"file_name"/)).not.toBeInTheDocument()
  })
})

describe('JournalRow — Binary send', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('shows the file by its name, not the recorded description as JSON', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/endpoints/:endpointId/history`, () =>
        HttpResponse.json({
          data: [{
            id: 'hist-binary', endpoint_id: ENDPOINT_ID, kind: 'request', method: 'POST', url: 'http://localhost:8000/api/avatars',
            request_headers: { 'Content-Type': 'image/png' },
            request_body: JSON.stringify({ type: 'file', file_name: 'photo.png', size: 2048 }),
            response_status_code: 201, response_headers: {}, response_body: '{}', duration_ms: 5, created_at: '2025-01-01T12:00:00.000000Z',
          }],
        })),
    )

    renderWithProviders(<RequestJournal standalone endpointId={ENDPOINT_ID} onOpenInTab={vi.fn()} />)
    await user.click(await screen.findByRole('button', { expanded: false }))
    await user.click(screen.getByRole('button', { name: /^Request/ }))

    // The file's row (a paperclip and its name) stands where the JSON block used to be.
    expect(screen.getByText('photo.png').querySelector('svg')).not.toBeNull()
    expect(screen.queryByLabelText('Request body')).not.toBeInTheDocument()
    expect(screen.queryByText(/"file_name"/)).not.toBeInTheDocument()
    expect(screen.queryByText(/"size"/)).not.toBeInTheDocument()
  })
})
