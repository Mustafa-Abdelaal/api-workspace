import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockExamples } from '@/test/handlers'
import { ExampleFormModal } from './ExampleFormModal'
import type { ComponentProps } from 'react'

const API = 'http://localhost:8000/api'
const endpointId = '01JRTEST000000ENDP0000001'

function renderModal(props: Partial<ComponentProps<typeof ExampleFormModal>> = {}) {
  return renderWithProviders(
    <ExampleFormModal
      endpointId={endpointId}
      open={true}
      onOpenChange={vi.fn()}
      onSaved={vi.fn()}
      {...props}
    />,
  )
}

describe('ExampleFormModal', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  // ── Happy path — create ──────────────────────────────────────────────────────

  it('creates a new example and calls onSaved on valid submit', async () => {
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderModal({ onSaved })

    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Happy Path')
    await user.click(screen.getByRole('button', { name: 'Create Example' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
  })

  // ── Happy path — edit ────────────────────────────────────────────────────────

  it('pre-fills fields in edit mode and saves on submit', async () => {
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderModal({ example: mockExamples[0], onSaved })

    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Happy Path')
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
  })

  // ── Validation — empty name ──────────────────────────────────────────────────

  it('shows an inline error when name is empty', async () => {
    const user = userEvent.setup()
    renderModal()

    await user.click(screen.getByRole('button', { name: 'Create Example' }))
    expect(screen.getByText('Name is required.')).toBeInTheDocument()
  })

  // ── Validation — invalid JSON ────────────────────────────────────────────────

  it('shows an error when a JSON field contains invalid JSON', async () => {
    const user = userEvent.setup()
    renderModal()

    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Test')
    await user.click(within(screen.getByRole('tablist', { name: 'Request Body input mode' })).getByRole('tab', { name: 'Raw' }))
    await user.type(screen.getByRole('textbox', { name: /request body/i }), 'not-valid-json')
    await user.click(screen.getByRole('button', { name: 'Create Example' }))

    expect(screen.getByText('The Request Body isn’t valid JSON — fix it before saving.')).toBeInTheDocument()
  })

  // ── Request Headers / Query Params as key-value rows ─────────────────────────

  it('pre-fills header rows from the example in edit mode', () => {
    renderModal({ example: mockExamples[0] })
    expect(screen.getByRole('textbox', { name: 'Request Headers: header name' })).toHaveValue('Authorization')
    expect(screen.getByRole('textbox', { name: 'Request Headers: header value' })).toHaveValue('Bearer token')
    expect(screen.queryByRole('textbox', { name: 'Query Params: param name' })).not.toBeInTheDocument()
  })

  it('saves header and query rows as maps, dropping blank-name rows', async () => {
    let payload: Record<string, unknown> | undefined
    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        payload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockExamples[0], ...payload } }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderModal({ onSaved })

    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Rows')
    await user.click(screen.getByRole('button', { name: 'Add header' }))
    await user.type(screen.getByRole('textbox', { name: 'Request Headers: header name' }), 'X-Trace')
    await user.type(screen.getByRole('textbox', { name: 'Request Headers: header value' }), 'abc')
    await user.click(screen.getByRole('button', { name: 'Add param' }))
    await user.click(screen.getByRole('button', { name: 'Add param' }))
    await user.type(screen.getAllByRole('textbox', { name: 'Query Params: param name' })[0], 'page')
    await user.type(screen.getAllByRole('textbox', { name: 'Query Params: param value' })[0], '2')
    await user.click(screen.getByRole('button', { name: 'Create Example' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(payload?.request_headers).toEqual({ 'X-Trace': 'abc' })
    expect(payload?.request_query_params).toEqual({ page: '2' })
  })

  it('saves null when every row is removed', async () => {
    let payload: Record<string, unknown> | undefined
    server.use(
      http.put(`${API}/examples/:id`, async ({ request }) => {
        payload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockExamples[0], ...payload } })
      }),
    )
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderModal({ example: mockExamples[0], onSaved })

    await user.click(screen.getByRole('button', { name: 'Remove header Authorization' }))
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(payload?.request_headers).toBeNull()
  })

  it('keeps a stored empty map as {} and shows non-string legacy values as text', async () => {
    let payload: Record<string, unknown> | undefined
    server.use(
      http.put(`${API}/examples/:id`, async ({ request }) => {
        payload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockExamples[0], ...payload } })
      }),
    )
    const legacy = {
      ...mockExamples[0],
      request_headers: {},
      request_query_params: { page: 2, filter: { a: 1 } } as unknown as Record<string, string>,
    }
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderModal({ example: legacy, onSaved })

    const values = screen.getAllByRole('textbox', { name: 'Query Params: param value' })
    expect(values[0]).toHaveValue('2')
    expect(values[1]).toHaveValue('{"a":1}')

    await user.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(payload?.request_headers).toEqual({})
  })

  it('refuses to save a header name listed twice', async () => {
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderModal({ example: mockExamples[0], onSaved })

    await user.click(screen.getByRole('button', { name: 'Add header' }))
    const names = screen.getAllByRole('textbox', { name: 'Request Headers: header name' })
    await user.type(names[1], 'Authorization')
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))

    expect(screen.getByText('Request Headers lists "Authorization" more than once.')).toBeInTheDocument()
    expect(onSaved).not.toHaveBeenCalled()
  })

  // ── Readable preview ─────────────────────────────────────────────────────────

  it('previews a JSON field in the readable view without losing the typed JSON', async () => {
    const user = userEvent.setup()
    renderModal()

    await user.click(within(screen.getByRole('tablist', { name: 'Request Body input mode' })).getByRole('tab', { name: 'Raw' }))
    const textarea = screen.getByRole('textbox', { name: /request body/i })
    await user.click(textarea)
    await user.paste('{"first_name":"Ada","is_admin":true}')
    const toggle = screen.getByRole('tablist', { name: 'Request Body view' })
    await user.click(within(toggle).getByRole('tab', { name: 'Readable' }))

    expect(screen.getByText('First name')).toBeInTheDocument()
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.getByText('Yes')).toBeInTheDocument()

    await user.click(within(toggle).getByRole('tab', { name: 'JSON' }))
    expect(screen.getByRole('textbox', { name: /request body/i })).toHaveValue('{"first_name":"Ada","is_admin":true}')
  })

  it('says so when the readable preview is asked for on invalid JSON', async () => {
    const user = userEvent.setup()
    renderModal()

    await user.click(within(screen.getByRole('tablist', { name: 'Request Body input mode' })).getByRole('tab', { name: 'Raw' }))
    await user.type(screen.getByRole('textbox', { name: /request body/i }), 'nope')
    await user.click(within(screen.getByRole('tablist', { name: 'Request Body view' })).getByRole('tab', { name: 'Readable' }))

    expect(screen.getByText(/isn’t valid JSON yet/)).toBeInTheDocument()
  })

  // ── Response headers and a text response body (UX-examples-text-headers) ─────

  it('saves a response body that isn’t JSON as text, with the response headers', async () => {
    let payload: Record<string, unknown> | undefined
    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        payload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockExamples[0], ...payload } }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderModal({ onSaved })

    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Rate limited')
    await user.click(screen.getByRole('button', { name: 'Add response header' }))
    await user.type(screen.getByRole('textbox', { name: 'Response Headers: response header name' }), 'Retry-After')
    await user.type(screen.getByRole('textbox', { name: 'Response Headers: response header value' }), '30')
    await user.click(within(screen.getByRole('tablist', { name: 'Response Body input mode' })).getByRole('tab', { name: 'Raw' }))
    await user.type(screen.getByRole('textbox', { name: /response body/i }), 'Too many requests')
    await user.click(within(screen.getByRole('tablist', { name: 'Response Body view' })).getByRole('tab', { name: 'Readable' }))
    expect(screen.getByText(/saved as text/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create Example' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(payload).toMatchObject({
      response_headers: { 'Retry-After': '30' },
      response_body: null,
      response_body_text: 'Too many requests',
    })
  })

  it('keeps a saved text body when Form is opened and the example is saved without editing a row', async () => {
    let payload: Record<string, unknown> | undefined
    server.use(
      http.put(`${API}/examples/:id`, async ({ request }) => {
        payload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockExamples[0], ...payload } })
      }),
    )
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderModal({ example: { ...mockExamples[0], response_body: null, response_body_text: 'Too many requests' }, onSaved })

    await user.click(within(screen.getByRole('tablist', { name: 'Response Body input mode' })).getByRole('tab', { name: 'Fields' }))
    expect(screen.getByText(/can’t be shown as rows, so it’s kept/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(payload).toMatchObject({ response_body: null, response_body_text: 'Too many requests' })
  })

  it('keeps a saved text body when a blank Form row is added and the example is saved', async () => {
    let payload: Record<string, unknown> | undefined
    server.use(
      http.put(`${API}/examples/:id`, async ({ request }) => {
        payload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockExamples[0], ...payload } })
      }),
    )
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderModal({ example: { ...mockExamples[0], response_body: null, response_body_text: 'Too many requests' }, onSaved })

    await user.click(within(screen.getByRole('tablist', { name: 'Response Body input mode' })).getByRole('tab', { name: 'Fields' }))
    const responseBody = screen.getByRole('group', { name: /Response Body/ })
    await user.click(within(responseBody).getByRole('button', { name: 'Add Row' }))
    expect(screen.getByText(/can’t be shown as rows, so it’s kept/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(payload).toMatchObject({ response_body: null, response_body_text: 'Too many requests' })
  })

  it('opens a saved text body in Raw and its response headers as rows', async () => {
    let payload: Record<string, unknown> | undefined
    server.use(
      http.put(`${API}/examples/:id`, async ({ request }) => {
        payload = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockExamples[0], ...payload } })
      }),
    )
    const textExample = {
      ...mockExamples[0],
      response_body: null,
      response_body_text: 'id,title\n1,Dune',
      response_headers: { 'Content-Type': 'text/csv' },
    }
    const user = userEvent.setup()
    const onSaved = vi.fn()
    renderModal({ example: textExample, onSaved })

    expect(screen.getByRole('textbox', { name: /response body/i })).toHaveValue('id,title\n1,Dune')
    expect(screen.getByRole('textbox', { name: 'Response Headers: response header value' })).toHaveValue('text/csv')

    await user.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
    expect(payload).toMatchObject({
      response_headers: { 'Content-Type': 'text/csv' },
      response_body: null,
      response_body_text: 'id,title\n1,Dune',
    })
  })

  // ── Bodies open in Form (Rule 14) ────────────────────────────────────────────

  it('opens both bodies in Form and saves typed rows as the request body', async () => {
    let posted: Record<string, unknown> | null = null
    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, async ({ request }) => {
        posted = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockExamples[0], ...posted } }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderModal()

    for (const label of ['Request Body', 'Response Body']) {
      expect(within(screen.getByRole('tablist', { name: `${label} input mode` })).getByRole('tab', { name: 'Fields' }))
        .toHaveAttribute('aria-selected', 'true')
    }
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Typed')
    const requestBody = within(screen.getByRole('group', { name: /request body/i }))
    await user.click(requestBody.getByRole('button', { name: /add row/i }))
    await user.type(requestBody.getByRole('combobox', { name: 'Request Body: row key' }), 'email')
    await user.type(requestBody.getByRole('combobox', { name: 'Request Body: row value' }), 'ada@example.com')
    await user.click(screen.getByRole('button', { name: 'Create Example' }))

    await waitFor(() => expect(posted).not.toBeNull())
    expect(posted!.request_body).toEqual({ email: 'ada@example.com' })
    expect(posted!.response_body).toBeNull()
  })

  it('opens a saved object body in typed rows and a list body in Raw', () => {
    renderModal({ example: { ...mockExamples[0], request_body: { qty: 2, vip: true }, response_body: [{ id: 1 }] as unknown as Record<string, unknown> } })

    expect(within(screen.getByRole('tablist', { name: 'Request Body input mode' })).getByRole('tab', { name: 'Fields' }))
      .toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('combobox', { name: 'Sent as for qty' })).toHaveTextContent('Number')
    expect(screen.getByRole('combobox', { name: 'Sent as for vip' })).toHaveTextContent('True/false')
    expect(within(screen.getByRole('tablist', { name: 'Response Body input mode' })).getByRole('tab', { name: 'Raw' }))
      .toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('textbox', { name: /response body/i })).toHaveValue('[\n  {\n    "id": 1\n  }\n]')
  })

  it('saves an untouched object body as it was, and keeps a saved {} in Raw as {}', async () => {
    let put: Record<string, unknown> | null = null
    server.use(
      http.put(`${API}/examples/:id`, async ({ request }) => {
        put = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: { ...mockExamples[0], ...put } })
      }),
    )
    const user = userEvent.setup()
    const requestBody = { name: 'Ada', tags: ['a', 'b'], address: { city: 'Cairo' }, qty: 2 }
    renderModal({ example: { ...mockExamples[0], request_body: requestBody, response_body: {} } })

    expect(within(screen.getByRole('tablist', { name: 'Response Body input mode' })).getByRole('tab', { name: 'Raw' }))
      .toHaveAttribute('aria-selected', 'true')
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(put).not.toBeNull())
    expect(put!.request_body).toEqual(requestBody)
    expect(put!.response_body).toEqual({})
  })

  it('keeps a list body when switching Raw → Form → Raw', async () => {
    const user = userEvent.setup()
    renderModal({ example: { ...mockExamples[0], response_body: [{ id: 1 }] as unknown as Record<string, unknown> } })
    const modes = within(screen.getByRole('tablist', { name: 'Response Body input mode' }))

    await user.click(modes.getByRole('tab', { name: 'Fields' }))
    await user.click(modes.getByRole('tab', { name: 'Raw' }))

    expect(screen.getByRole('textbox', { name: /response body/i })).toHaveValue('[\n  {\n    "id": 1\n  }\n]')
  })

  // ── API error surfacing ──────────────────────────────────────────────────────

  it('surfaces a 422 validation error returned by the API', async () => {
    server.use(
      http.post(`${API}/endpoints/:endpointId/examples`, () =>
        HttpResponse.json(
          {
            message: 'The name has already been taken.',
            errors: { name: ['The name has already been taken.'] },
          },
          { status: 422 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderModal()

    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Duplicate')
    await user.click(screen.getByRole('button', { name: 'Create Example' }))

    await waitFor(() =>
      expect(screen.getByText('The name has already been taken.')).toBeInTheDocument(),
    )
  })

  // ── Cancel ───────────────────────────────────────────────────────────────────

  it('calls onOpenChange(false) when Cancel is clicked', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    renderModal({ onOpenChange })

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
