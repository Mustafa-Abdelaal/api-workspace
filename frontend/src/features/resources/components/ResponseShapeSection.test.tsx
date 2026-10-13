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

  // The envelope itself (data / links / meta) is drawn by the tree passed as children — see
  // ResourceContractTree.test.tsx — so this section only renders what sits around it.
  it('renders its children (the response tree) between the controls and the extra keys', () => {
    renderWithProviders(
      <ResponseShapeSection endpoint={base} resource={resource} canEdit>
        <div>response tree</div>
      </ResponseShapeSection>,
    )
    expect(screen.getByText('response tree')).toBeInTheDocument()
  })

  it('keeps a paginated response under data and says why the box is locked', () => {
    renderSection({ ...base, response_shape: 'paginated', response_wrapped: false })

    const box = screen.getByRole('checkbox', { name: /response is inside a data key/i })
    expect(box).toBeChecked()
    expect(box).toHaveAttribute('aria-disabled', 'true')
    expect(box).toHaveAccessibleDescription('A paginated response always has data, links and meta.')
  })

  it('names a bare list\'s item Resource and offers no place for extra keys', async () => {
    renderSection({ ...base, response_shape: 'list', response_wrapped: false })

    expect(screen.getByText(/the body is a bare list/i)).toHaveTextContent('UserResource')
    await waitFor(() => expect(screen.queryByRole('button', { name: /add a key/i })).not.toBeInTheDocument())
  })

  it('lists the extra keys beside data, as this endpoint\'s own', async () => {
    mockExtras([{ ...mockResourceFields[0], id: 'x1', fieldable_id: base.id, fieldable_type: 'endpoint', name: 'cashier_total_sales', type: 'number' }])
    renderSection()

    const table = await screen.findByRole('table', { name: 'Additional response fields' })
    expect(table).toHaveTextContent('cashier_total_sales')
    expect(screen.getByText(/on this endpoint only/i)).toHaveTextContent('Beside data')
  })

  it('shows no "No fields defined yet." line when the endpoint has no extra keys', async () => {
    renderSection()
    await screen.findByRole('button', { name: /add a key beside data/i })
    expect(screen.queryByText('No fields defined yet.')).not.toBeInTheDocument()
  })

  // ── Changing the shape ─────────────────────────────────────────────────────

  it('sends the chosen shape', async () => {
    const bodies = captureUpdate()
    renderSection()

    await userEvent.setup().click(screen.getByRole('button', { name: 'Paginated' }))

    await waitFor(() => expect(bodies).toEqual([{ response_shape: 'paginated' }]))
  })

  it('marks the current shape as pressed', () => {
    renderSection({ ...base, response_shape: 'list' })

    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Object' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('does not send anything when the current shape is clicked again', async () => {
    const bodies = captureUpdate()
    renderSection()

    await userEvent.setup().click(screen.getByRole('button', { name: 'Object' }))

    expect(bodies).toEqual([])
  })

  it('toggles whether the response is under data', async () => {
    const bodies = captureUpdate()
    renderSection()

    await userEvent.setup().click(screen.getByRole('checkbox', { name: /response is inside a data key/i }))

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

    await user.click(await screen.findByRole('button', { name: /add a key beside data/i }))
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
    expect(screen.queryByRole('button', { name: /add a key/i })).not.toBeInTheDocument()
  })
})
