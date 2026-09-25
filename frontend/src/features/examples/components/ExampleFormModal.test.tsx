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
    await user.type(screen.getByRole('textbox', { name: /request body/i }), 'not-valid-json')
    await user.click(screen.getByRole('button', { name: 'Create Example' }))

    expect(screen.getByText('One or more JSON fields contain invalid JSON.')).toBeInTheDocument()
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

    await user.type(screen.getByRole('textbox', { name: /response body/i }), 'nope')
    await user.click(within(screen.getByRole('tablist', { name: 'Response Body view' })).getByRole('tab', { name: 'Readable' }))

    expect(screen.getByText(/isn’t valid JSON yet/)).toBeInTheDocument()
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
