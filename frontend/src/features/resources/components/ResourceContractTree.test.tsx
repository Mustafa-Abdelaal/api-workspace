import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser, mockResources, mockResourceFields, syncedProjectIntegrationsHandler } from '@/test/handlers'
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
    enum_labels: null, sample_value: null, alternatives: null,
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
    expect(screen.queryByRole('button', { name: /: toggle / })).not.toBeInTheDocument()
  })

  // ── Nested resource link rendering ────────────────────────────────────────────

  it('renders a field with resource_id as a clickable nested reference instead of a bare type badge', async () => {
    mockNestedFieldEndpoints({ [loginResource.id]: loginFields, [userResource.id]: userFields })
    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} />)

    await waitFor(() => expect(screen.getByText('token')).toBeInTheDocument())
    // The toggle names the field too, so two fields linked to one Resource stay distinguishable.
    expect(screen.getByRole('button', { name: 'user: toggle UserResource shape' })).toBeInTheDocument()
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

  it('labels a nested Resource View when it is source-managed or the viewer can\'t edit', async () => {
    mockNestedFieldEndpoints({ [loginResource.id]: loginFields, [userResource.id]: userFields })
    server.use(syncedProjectIntegrationsHandler())
    const managedUser = { ...userResource, source: { key: 'UserResource' } }
    const { unmount } = renderWithProviders(
      <ResourceContractTree resourceId={loginResource.id} allResources={[...mockResources, loginResource, managedUser]} />,
    )
    expect(await screen.findByRole('button', { name: `View ${userResource.name}` })).toBeInTheDocument()
    unmount()

    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} canEditResources={false} />)
    expect(await screen.findByRole('button', { name: `View ${userResource.name}` })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: `Edit ${userResource.name}` })).not.toBeInTheDocument()
  })

  // ── Required/nullable indicators ──────────────────────────────────────────────

  it('leaves an always-present response field unmarked and tags one that may be absent as "optional"', async () => {
    const presenceFields: Field[] = [
      field({ fieldable_id: loginResource.id, name: 'token', type: 'string', required: true }),
      field({ fieldable_id: loginResource.id, name: 'refresh', type: 'string', required: false }),
    ]
    mockNestedFieldEndpoints({ [loginResource.id]: presenceFields })
    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} />)

    const tokenRow = (await screen.findByText('token')).closest('[role="row"]') as HTMLElement
    const refreshRow = screen.getByText('refresh').closest('[role="row"]') as HTMLElement
    expect(within(tokenRow).queryByText('optional')).not.toBeInTheDocument()
    expect(within(refreshRow).getByText('optional')).toBeInTheDocument()
    expect(screen.queryByText('req')).not.toBeInTheDocument()
  })

  it('tags a nullable field with the word "nullable"', async () => {
    const nullableFields: Field[] = [
      field({ fieldable_id: loginResource.id, name: 'note', type: 'string', nullable: true }),
    ]
    mockNestedFieldEndpoints({ [loginResource.id]: nullableFields })
    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} />)

    await waitFor(() => expect(screen.getByText('note')).toBeInTheDocument())
    expect(screen.getByText('nullable')).toBeInTheDocument()
  })

  // The type column used to shift right by one indent per nesting level; indentation now lives inside
  // the name cell, so every row is a direct row of the same table grid.
  it('renders nested fields as rows of the same table as their parent', async () => {
    mockNestedFieldEndpoints({ [loginResource.id]: loginFields, [userResource.id]: userFields })
    const user = userEvent.setup()
    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} />)

    await user.click(await screen.findByRole('button', { name: /toggle userresource shape/i }))
    const table = screen.getByRole('table', { name: 'LoginResource contract' })
    await waitFor(() => expect(within(table).getByText('email')).toBeInTheDocument())
    expect(within(table).getByText('email').closest('[role="row"]')).not.toBeNull()
  })

  // ── Parent-chain (Own Fields / Extends) rendering — Phase 6.2 P2-8 ────────────
  // Confirms the endpoint Contract tab's existing per-field inheritance display
  // (already wired via ContractView.tsx, shipped pre-Phase-6.2) actually renders
  // both an "Own Fields" and an "Extends <Parent>" section, each with their own
  // fields, for a resource that has a `parent_id` — the exact scenario the P2-8
  // finding claimed was missing.

  it('renders own fields and an "Inherited from <Parent>" group with the parent\'s fields for a resource with a parent_id', async () => {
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
    expect(screen.getByText(/Inherited from/)).toBeInTheDocument()
    expect(screen.getAllByText('UserResource').length).toBeGreaterThan(0)
    expect(screen.getByText('id')).toBeInTheDocument()
    expect(screen.getByText('email')).toBeInTheDocument()
  })

  // ── Response envelope (Contract view) ─────────────────────────────────────────

  it('draws a wrapped response as a data row holding the Resource, expanded by default', async () => {
    mockNestedFieldEndpoints({ [loginResource.id]: loginFields, [userResource.id]: userFields })
    renderWithProviders(
      <ResourceContractTree
        resourceId={loginResource.id}
        allResources={allResources}
        envelope={{ underData: true, isList: false, isPaginated: false }}
      />,
    )

    const dataToggle = await screen.findByRole('button', { name: 'data: toggle LoginResource shape' })
    expect(dataToggle).toHaveAttribute('aria-expanded', 'true')
    expect(await screen.findByText('token')).toBeInTheDocument()
    expect(screen.queryByText('links')).not.toBeInTheDocument()
  })

  it('draws a paginated response as data holding a list, plus the paginator\'s links and meta', async () => {
    mockNestedFieldEndpoints({ [loginResource.id]: loginFields })
    renderWithProviders(
      <ResourceContractTree
        resourceId={loginResource.id}
        allResources={allResources}
        envelope={{ underData: true, isList: true, isPaginated: true }}
      />,
    )

    expect(await screen.findByText('LoginResource[]')).toBeInTheDocument()
    expect(screen.getByText('links')).toBeInTheDocument()
    expect(screen.getByText('meta')).toBeInTheDocument()
  })

  it('puts the Resource fields at the root when the response is not wrapped', async () => {
    mockNestedFieldEndpoints({ [loginResource.id]: loginFields })
    renderWithProviders(
      <ResourceContractTree
        resourceId={loginResource.id}
        allResources={allResources}
        envelope={{ underData: false, isList: false, isPaginated: false }}
      />,
    )

    expect(await screen.findByText('token')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^data:/ })).not.toBeInTheDocument()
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
    expect(screen.queryByRole('button', { name: /: toggle / })).not.toBeInTheDocument()
  })
})

describe('ResourceContractTree — copy name', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    mockNestedFieldEndpoints({ [loginResource.id]: loginFields, [userResource.id]: userFields })
  })

  it('copies a field name from its row, nested rows included', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} />)

    await user.click(await screen.findByRole('button', { name: 'Copy field name token' }))
    expect(writeText).toHaveBeenLastCalledWith('token')

    await user.click(screen.getByRole('button', { name: /toggle userresource shape/i }))
    await user.click(await screen.findByRole('button', { name: 'Copy field name email' }))
    expect(writeText).toHaveBeenLastCalledWith('email')
  })
})

describe('ResourceContractTree — filter and Expand all', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    mockNestedFieldEndpoints({ [loginResource.id]: loginFields, [userResource.id]: userFields })
  })

  /** jsdom has no CSS: assert the hooks the stylesheet acts on, not computed visibility. */
  const rowOf = (name: string) => screen.getByText(name).closest('[role="row"]')!

  it('shows no controls unless asked for — the Resource manager draws the tree without them', async () => {
    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} />)
    await screen.findByText('token')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /expand all/i })).not.toBeInTheDocument()
  })

  it('Expand all opens every nested shape and Collapse all closes them again', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} controls />)

    await user.click(await screen.findByRole('button', { name: 'Expand all' }))
    await waitFor(() => expect(screen.getByText('email')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /toggle userresource shape/i })).toHaveAttribute('aria-expanded', 'true')

    await user.click(screen.getByRole('button', { name: 'Collapse all' }))
    expect(screen.queryByText('email')).not.toBeInTheDocument()
  })

  it('filters inside collapsed nested shapes, keeps the rows that lead to a match, and Escape clears', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} controls />)

    const box = await screen.findByRole('textbox', { name: 'Filter LoginResource fields' })
    await user.type(box, 'EMA')

    // The nested shape opened on its own so the match inside it could be found.
    await waitFor(() => expect(rowOf('email')).toHaveAttribute('data-match'))
    expect(rowOf('token')).toHaveClass('hidden')
    // `user` doesn't match but leads to one: it hides only when nothing under it matches.
    expect(rowOf('user')).not.toHaveAttribute('data-match')
    expect(rowOf('user')).not.toHaveClass('hidden')
    expect(rowOf('user').className).toContain(':has([data-match])')
    expect(screen.getByText(/No LoginResource field matches “EMA”/)).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(box).toHaveValue('')
    // Back to the user's own expansion: the shape the filter opened closes again.
    expect(screen.queryByText('email')).not.toBeInTheDocument()
    expect(rowOf('token')).not.toHaveClass('hidden')
  })

  it('looks inside a shape the user closed, and keeps every shape open while filtering', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ResourceContractTree resourceId={loginResource.id} allResources={allResources} controls />)

    const toggle = await screen.findByRole('button', { name: /toggle userresource shape/i })
    await user.click(toggle)
    await waitFor(() => expect(screen.getByText('email')).toBeInTheDocument())
    await user.click(toggle)
    expect(screen.queryByText('email')).not.toBeInTheDocument()

    await user.type(screen.getByRole('textbox', { name: 'Filter LoginResource fields' }), 'ema')
    await waitFor(() => expect(rowOf('email')).toHaveAttribute('data-match'))
    expect(toggle).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Clear filter' }))
    expect(screen.getByRole('textbox', { name: 'Filter LoginResource fields' })).toHaveValue('')
    expect(toggle).toBeEnabled()
    // The user's own choice (closed) comes back.
    expect(screen.queryByText('email')).not.toBeInTheDocument()
  })

  it('offers the filter on a flat Resource from 10 fields up', async () => {
    const flat = { ...userResource, id: '01JRTEST000000RSRC00FLAT01', name: 'FlatResource' }
    const flatFields = (n: number) =>
      Array.from({ length: n }, (_, i) => field({ fieldable_id: flat.id, name: `field_${i}`, type: 'string' }))

    mockNestedFieldEndpoints({ [flat.id]: flatFields(9) })
    const { unmount } = renderWithProviders(<ResourceContractTree resourceId={flat.id} allResources={[flat]} controls />)
    await screen.findByText('field_8')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /expand all/i })).not.toBeInTheDocument()
    unmount()

    const flatTen = { ...flat, id: '01JRTEST000000RSRC00FLAT10' }
    mockNestedFieldEndpoints({ [flatTen.id]: flatFields(10).map((f) => ({ ...f, fieldable_id: flatTen.id })) })
    renderWithProviders(<ResourceContractTree resourceId={flatTen.id} allResources={[flatTen]} controls />)
    expect(await screen.findByRole('textbox', { name: 'Filter FlatResource fields' })).toBeInTheDocument()
    // Nothing nests here, so there is nothing to expand.
    expect(screen.queryByRole('button', { name: /expand all/i })).not.toBeInTheDocument()
  })
})
