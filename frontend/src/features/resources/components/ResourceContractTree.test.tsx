import { beforeEach, describe, it, expect } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser, mockResources, mockResourceFields } from '@/test/handlers'
import { ResourceContractTree } from './ResourceContractTree'
import type { Resource } from '@/types/resource'
import type { Field } from '@/types/field'

const API = 'http://localhost:8000/api'

const loginResource: Resource = {
  id: '01JRTEST000000RSRC00LOGIN1',
  project_id: mockResources[0].project_id,
  parent_id: null,
  name: 'LoginResource',
  description: null,
  source: null,
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
}

const userResource: Resource = {
  id: '01JRTEST000000RSRC00USER01',
  project_id: mockResources[0].project_id,
  parent_id: null,
  name: 'UserResource',
  description: null,
  source: null,
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
}

function field(overrides: Partial<Field> & { name: string; type: Field['type']; fieldable_id: string }): Field {
  return {
    id: `field-${overrides.fieldable_id}-${overrides.name}`,
    fieldable_type: 'resource',
    required: true,
    nullable: false,
    default_value: null,
    example: null,
    description: null,
    enum_values: null,
    resource_id: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

const loginFields: Field[] = [
  field({ fieldable_id: loginResource.id, name: 'token', type: 'string' }),
  field({ fieldable_id: loginResource.id, name: 'user', type: 'object', resource_id: userResource.id }),
]

const userFields: Field[] = [
  field({ fieldable_id: userResource.id, name: 'id', type: 'string' }),
  field({ fieldable_id: userResource.id, name: 'email', type: 'string' }),
]

function mockNestedFieldEndpoints(byResourceId: Record<string, Field[]>) {
  server.use(
    http.get(`${API}/resources/:resourceId/fields`, ({ params }) => {
      const fields = byResourceId[params.resourceId as string] ?? []
      return HttpResponse.json({ data: fields })
    }),
  )
}

const allResources = [...mockResources, loginResource, userResource]

describe('ResourceContractTree', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  // ── Regression: existing ancestor (parent_id) chain rendering ────────────────

  it('renders the ancestor chain fields for a resource with no nested references', async () => {
    renderWithProviders(
      <ResourceContractTree resourceId={mockResources[0].id} allResources={mockResources} />,
    )
    await waitFor(() => {
      const expected = mockResourceFields.filter((f) => f.fieldable_id === mockResources[0].id)
      expected.forEach((f) => expect(screen.getByText(f.name)).toBeInTheDocument())
    })
    // Plain fields (no resource_id) still render a bare type badge, not a link.
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  // ── Nested resource link rendering ────────────────────────────────────────────

  it('renders a field with resource_id as a clickable nested reference instead of a bare type badge', async () => {
    mockNestedFieldEndpoints({ [loginResource.id]: loginFields, [userResource.id]: userFields })
    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} />)

    await waitFor(() => expect(screen.getByText('token')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /toggle userresource shape/i })).toBeInTheDocument()
    expect(screen.queryByText('object')).not.toBeInTheDocument()
  })

  it('expands the nested resource shape on click and collapses again on a second click', async () => {
    mockNestedFieldEndpoints({ [loginResource.id]: loginFields, [userResource.id]: userFields })
    const user = userEvent.setup()
    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} />)

    const toggle = await screen.findByRole('button', { name: /toggle userresource shape/i })
    expect(screen.queryByText('email')).not.toBeInTheDocument()

    await user.click(toggle)
    await waitFor(() => expect(screen.getByText('email')).toBeInTheDocument())
    expect(screen.getByText('id')).toBeInTheDocument()

    await user.click(toggle)
    expect(screen.queryByText('email')).not.toBeInTheDocument()
  })

  // ── Edit affordance on nested resources ───────────────────────────────────────

  it('opens ResourceFieldManager for the nested resource on edit click, without toggling the expand preview', async () => {
    mockNestedFieldEndpoints({ [loginResource.id]: loginFields, [userResource.id]: userFields })
    const user = userEvent.setup()
    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} />)

    const editButton = await screen.findByRole('button', { name: /edit userresource/i })
    await user.click(editButton)

    expect(useUIStore.getState().fieldManagerResourceId).toBe(userResource.id)
    expect(screen.queryByText('email')).not.toBeInTheDocument()
  })

  // ── Required/nullable indicators ──────────────────────────────────────────────

  it('renders a filled dot (not the bare word "req") for a required field', async () => {
    const requiredFields: Field[] = [
      field({ fieldable_id: loginResource.id, name: 'token', type: 'string', required: true }),
    ]
    mockNestedFieldEndpoints({ [loginResource.id]: requiredFields })
    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} />)

    await waitFor(() => expect(screen.getByText('token')).toBeInTheDocument())
    expect(screen.getByTitle('Required')).toBeInTheDocument()
    expect(screen.queryByText('req')).not.toBeInTheDocument()
  })

  it('renders an outlined dot (not the bare word "null") for a nullable field', async () => {
    const nullableFields: Field[] = [
      field({ fieldable_id: loginResource.id, name: 'note', type: 'string', nullable: true }),
    ]
    mockNestedFieldEndpoints({ [loginResource.id]: nullableFields })
    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} />)

    await waitFor(() => expect(screen.getByText('note')).toBeInTheDocument())
    expect(screen.getByTitle('Nullable')).toBeInTheDocument()
    expect(screen.queryByText('null')).not.toBeInTheDocument()
  })

  // ── Parent-chain (Own Fields / Extends) rendering — Phase 6.2 P2-8 ────────────
  // Confirms the endpoint Contract tab's existing per-field inheritance display
  // (already wired via ContractView.tsx, shipped pre-Phase-6.2) actually renders
  // both an "Own Fields" and an "Extends <Parent>" section, each with their own
  // fields, for a resource that has a `parent_id` — the exact scenario the P2-8
  // finding claimed was missing.

  it('renders both "Own Fields" and "Extends <Parent>" sections with their respective fields for a resource with a parent_id', async () => {
    const adminResource: Resource = {
      ...loginResource,
      id: '01JRTEST000000RSRC00ADMIN1',
      name: 'AdminResource',
      parent_id: userResource.id,
    }
    const adminFields: Field[] = [
      field({ fieldable_id: adminResource.id, name: 'role', type: 'string' }),
    ]
    mockNestedFieldEndpoints({ [adminResource.id]: adminFields, [userResource.id]: userFields })
    renderWithProviders(
      <ResourceContractTree resourceId={adminResource.id} allResources={[...allResources, adminResource]} />,
    )

    await waitFor(() => expect(screen.getByText('role')).toBeInTheDocument())
    expect(screen.getByText('Own Fields')).toBeInTheDocument()
    expect(screen.getByText('Extends')).toBeInTheDocument()
    expect(screen.getAllByText('UserResource').length).toBeGreaterThan(0)
    expect(screen.getByText('id')).toBeInTheDocument()
    expect(screen.getByText('email')).toBeInTheDocument()
  })

  // ── Cycle guard ────────────────────────────────────────────────────────────────

  it('falls back to a plain type badge instead of rendering an infinite link when resource_id references the current resource itself', async () => {
    const selfReferencing: Field[] = [
      field({ fieldable_id: loginResource.id, name: 'self', type: 'object', resource_id: loginResource.id }),
    ]
    mockNestedFieldEndpoints({ [loginResource.id]: selfReferencing })
    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} />)

    await waitFor(() => expect(screen.getByText('self')).toBeInTheDocument())
    expect(screen.getByText('object')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
