import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser } from '@/test/handlers'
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

function renderPicker(overrides: Partial<React.ComponentProps<typeof TokenPathPicker>> = {}) {
  const onChange = overrides.onChange ?? vi.fn()
  const utils = renderWithProviders(
    <TokenPathPicker
      projectId="proj-1"
      resourceId={overrides.resourceId ?? rootResource.id}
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

  // ── Manual fallback ────────────────────────────────────────────────────────

  it('always renders a manual-entry input regardless of whether a resource is linked', () => {
    renderPicker({ resourceId: null })
    expect(screen.getByLabelText('Token response path')).toBeInTheDocument()
    expect(screen.queryByText('status')).not.toBeInTheDocument()
  })

  it('typing in the manual input calls onChange with the raw text', async () => {
    const user = userEvent.setup()
    const { onChange } = renderPicker({ resourceId: null })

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
    renderPicker({ resourceId: null, disabled: true })
    expect(screen.getByLabelText('Token response path')).toBeDisabled()
  })

  it('reflects an externally-controlled value in the manual input', () => {
    renderPicker({ resourceId: null, value: 'data.user.token' })
    expect(screen.getByLabelText('Token response path')).toHaveValue('data.user.token')
  })
})
