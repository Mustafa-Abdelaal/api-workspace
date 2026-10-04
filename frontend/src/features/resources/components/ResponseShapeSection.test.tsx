import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints, mockResources, mockResourceFields } from '@/test/handlers'
import { ResponseShapeSection } from './ResponseShapeSection'
import type { Endpoint } from '@/types/endpoint'

const API = 'http://localhost:8000/api'
const resource = mockResources[0]
const base: Endpoint = { ...mockEndpoints[0], resource_id: resource.id, response_shape: 'single', response_wrapped: true }

function mockExtras(fields: object[] = []) {
  server.use(http.get(`${API}/endpoints/${base.id}/response-fields`, () => HttpResponse.json({ data: fields })))
}

/** Captures the body of the PATCH /endpoints/:id the section sends. */
function captureUpdate() {
  const bodies: Record<string, unknown>[] = []
  server.use(
    http.patch(`${API}/endpoints/${base.id}`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      bodies.push(body)
      return HttpResponse.json({ data: { ...base, ...body } })
    }),
  )
  return bodies
}

function renderSection(endpoint: Endpoint = base, canEdit = true) {
  return renderWithProviders(<ResponseShapeSection endpoint={endpoint} resource={resource} canEdit={canEdit} />)
}

describe('ResponseShapeSection', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    mockExtras()
  })

  // ── Reading the shape ──────────────────────────────────────────────────────

  it('outlines a wrapped single object as data holding the Resource', () => {
    renderSection()

    const outline = screen.getByLabelText('Response outline')
    expect(outline).toHaveTextContent('data')
    expect(outline).toHaveTextContent('UserResource')
    expect(outline).not.toHaveTextContent('links')
  })

  it('outlines a paginated response with its links and meta, always under data', () => {
    renderSection({ ...base, response_shape: 'paginated', response_wrapped: false })

    const outline = screen.getByLabelText('Response outline')
    expect(outline).toHaveTextContent('UserResource[]')
    expect(outline).toHaveTextContent('links')
    expect(outline).toHaveTextContent('meta')
    expect(screen.getByRole('checkbox', { name: /under a data key/i })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /under a data key/i })).toHaveAttribute('aria-disabled', 'true')
  })

  it('outlines a bare list and says extra keys have nowhere to go', () => {
    renderSection({ ...base, response_shape: 'list', response_wrapped: false })

    expect(screen.getByLabelText('Response outline')).toHaveTextContent('a list of UserResource')
    expect(screen.getByText(/nowhere for extra keys to go/i)).toBeInTheDocument()
  })

  it('lists the extra fields beside the Resource', async () => {
    mockExtras([{ ...mockResourceFields[0], id: 'x1', fieldable_id: base.id, fieldable_type: 'endpoint', name: 'cashier_total_sales', type: 'number' }])
    renderSection()

    await waitFor(() => expect(screen.getByLabelText('Response outline')).toHaveTextContent('cashier_total_sales'))
    expect(screen.getByLabelText('Response outline')).toHaveTextContent('additional')
  })

  // ── Changing the shape ─────────────────────────────────────────────────────

  it('sends the chosen shape', async () => {
    const bodies = captureUpdate()
    renderSection()

    await userEvent.setup().click(screen.getByRole('button', { name: 'Paginated list' }))

    await waitFor(() => expect(bodies).toEqual([{ response_shape: 'paginated' }]))
  })

  it('marks the current shape as pressed', () => {
    renderSection({ ...base, response_shape: 'list' })

    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Single object' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('does not send anything when the current shape is clicked again', async () => {
    const bodies = captureUpdate()
    renderSection()

    await userEvent.setup().click(screen.getByRole('button', { name: 'Single object' }))

    expect(bodies).toEqual([])
  })

  it('toggles whether the response is under data', async () => {
    const bodies = captureUpdate()
    renderSection()

    await userEvent.setup().click(screen.getByRole('checkbox', { name: /under a data key/i }))

    await waitFor(() => expect(bodies).toEqual([{ response_wrapped: false }]))
  })

  it('adds an extra field through the field table', async () => {
    let sent: unknown = null
    server.use(
      http.post(`${API}/endpoints/${base.id}/response-fields/batch`, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ data: [] }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderSection()

    await user.click(await screen.findByRole('button', { name: /add field/i }))
    await user.type(screen.getByPlaceholderText('field_name'), 'status')
    await user.click(screen.getByRole('button', { name: /^save/i }))

    await waitFor(() => expect(sent).toMatchObject({ fields: [{ name: 'status', type: 'string' }] }))
  })

  // ── Read-only ──────────────────────────────────────────────────────────────

  it('shows the shape as text, without controls, when the user cannot edit', () => {
    renderSection({ ...base, response_shape: 'paginated' }, false)

    expect(screen.getByText('Paginated list under data')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Response shape' })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /add field/i })).not.toBeInTheDocument()
  })
})
