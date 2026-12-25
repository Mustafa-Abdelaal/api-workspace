import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockEndpoints, mockUser } from '@/test/handlers'
import type { Endpoint } from '@/types/endpoint'
import type { Resource } from '@/types/resource'
import type { Field } from '@/types/field'
import { TokenPathPicker } from './TokenPathPicker'

const API = 'http://localhost:8000/api'

const rootResource: Resource = {
  id: 'resource-root',
  project_id: 'proj-1',
  parent_id: null,
  name: 'LoginResponse',
  description: null,
  source: null,
  created_at: '',
  updated_at: '',
}

const tokenResource: Resource = {
  id: 'resource-token',
  project_id: 'proj-1',
  parent_id: null,
  name: 'Token',
  description: null,
  source: null,
  created_at: '',
  updated_at: '',
}

function makeField(overrides: Partial<Field>): Field {
  return {
    id: `field-${overrides.name}`,
    fieldable_id: rootResource.id,
    fieldable_type: 'resource',
    name: 'field',
    type: 'string',
    required: false,
    nullable: false,
    default_value: null,
    example: null,
    description: null,
    enum_values: null,
    enum_labels: null, sample_value: null, alternatives: null,
    resource_id: null,
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

function mockTree() {
  server.use(
    http.get(`${API}/projects/proj-1/resources`, () =>
      HttpResponse.json({ data: [rootResource, tokenResource] }),
    ),
    http.get(`${API}/resources/${rootResource.id}/fields`, () =>
      HttpResponse.json({
        data: [
          makeField({ name: 'user', type: 'object', resource_id: tokenResource.id }),
          makeField({ name: 'status', type: 'string' }),
        ],
      }),
    ),
    http.get(`${API}/resources/${tokenResource.id}/fields`, () =>
      HttpResponse.json({
        data: [makeField({ name: 'access_token', type: 'string', fieldable_id: tokenResource.id })],
      }),
    ),
  )
}

/** A bare Resource at the response root — what a linked `resource_id` meant before ADR 030. */
function endpointFor(resourceId: string | null, overrides: Partial<Endpoint> = {}): Endpoint {
  return { ...mockEndpoints[0], resource_id: resourceId, response_wrapped: false, ...overrides }
}

function renderPicker(overrides: Partial<React.ComponentProps<typeof TokenPathPicker>> = {}) {
  const onChange = overrides.onChange ?? vi.fn()
  const utils = renderWithProviders(
    <TokenPathPicker
      projectId="proj-1"
      endpoint={overrides.endpoint === undefined ? endpointFor(rootResource.id) : overrides.endpoint}
      value={overrides.value ?? ''}
      onChange={onChange}
      disabled={overrides.disabled}
    />,
  )
  return { ...utils, onChange }
}

describe('TokenPathPicker', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    mockTree()
  })

  // ── Happy path ─────────────────────────────────────────────────────────────

  it('walks into a nested resource field and selects a leaf to build a dotted path', async () => {
    const user = userEvent.setup()
    const { onChange } = renderPicker()

    await waitFor(() => expect(screen.getByText('user')).toBeInTheDocument())
    await user.click(screen.getByText('user'))

    await waitFor(() => expect(screen.getByText('user.access_token')).toBeInTheDocument())
    await user.click(screen.getByText('user.access_token'))

    expect(onChange).toHaveBeenCalledWith('user.access_token')
  })

  it('selects a top-level leaf field directly', async () => {
    const user = userEvent.setup()
    const { onChange } = renderPicker()

    await waitFor(() => expect(screen.getByText('status')).toBeInTheDocument())
    await user.click(screen.getByText('status'))

    expect(onChange).toHaveBeenCalledWith('status')
  })

  // ── Response shape (ADR 030) ───────────────────────────────────────────────

  it('prefixes the paths with data when the Resource is returned under data', async () => {
    const user = userEvent.setup()
    const { onChange } = renderPicker({ endpoint: endpointFor(rootResource.id, { response_wrapped: true }) })

    await waitFor(() => expect(screen.getByText('data.status')).toBeInTheDocument())
    await user.click(screen.getByText('data.status'))

    expect(onChange).toHaveBeenCalledWith('data.status')
  })

  it('addresses the first item of a paginated list', async () => {
    renderPicker({ endpoint: endpointFor(rootResource.id, { response_shape: 'paginated' }) })

    await waitFor(() => expect(screen.getByText('data.0.status')).toBeInTheDocument())
  })

  it('addresses the first item of a bare list as 0', async () => {
    renderPicker({ endpoint: endpointFor(rootResource.id, { response_shape: 'list', response_wrapped: false }) })

    await waitFor(() => expect(screen.getByText('0.status')).toBeInTheDocument())
  })

  it('lists the endpoint’s extra fields at the root, but not for a bare list', async () => {
    const extra = makeField({ name: 'cashier_total', fieldable_id: 'endpoint-1', fieldable_type: 'endpoint' })
    server.use(http.get(`${API}/endpoints/:endpointId/response-fields`, () => HttpResponse.json({ data: [extra] })))
    const { unmount } = renderPicker({ endpoint: endpointFor(rootResource.id, { response_wrapped: true }) })

    await waitFor(() => expect(screen.getByText('cashier_total')).toBeInTheDocument())
    unmount()

    renderPicker({ endpoint: endpointFor(rootResource.id, { response_shape: 'list', response_wrapped: false }) })
    await waitFor(() => expect(screen.getByText('0.status')).toBeInTheDocument())
    expect(screen.queryByText('cashier_total')).not.toBeInTheDocument()
  })

  // ── Manual fallback ────────────────────────────────────────────────────────

  it('always renders a manual-entry input regardless of whether a resource is linked', () => {
    renderPicker({ endpoint: null })
    expect(screen.getByLabelText('Token response path')).toBeInTheDocument()
    expect(screen.queryByText('status')).not.toBeInTheDocument()
  })

  it('typing in the manual input calls onChange with the raw text', async () => {
    const user = userEvent.setup()
    const { onChange } = renderPicker({ endpoint: null })

    await user.type(screen.getByLabelText('Token response path'), 'data.token')

    expect(onChange).toHaveBeenLastCalledWith('n')
  })

  // ── Empty state ────────────────────────────────────────────────────────────

  it('shows "No fields defined" when the linked resource has no fields', async () => {
    server.use(http.get(`${API}/resources/${rootResource.id}/fields`, () => HttpResponse.json({ data: [] })))
    renderPicker()

    await waitFor(() => expect(screen.getByText('No fields defined.')).toBeInTheDocument())
  })

  // ── Boundary / disabled ────────────────────────────────────────────────────

  it('disables the manual-entry input when disabled is true', () => {
    renderPicker({ endpoint: null, disabled: true })
    expect(screen.getByLabelText('Token response path')).toBeDisabled()
  })

  it('reflects an externally-controlled value in the manual input', () => {
    renderPicker({ endpoint: null, value: 'data.user.token' })
    expect(screen.getByLabelText('Token response path')).toHaveValue('data.user.token')
  })
})
