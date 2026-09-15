import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PostmanImportTree } from './PostmanImportTree'
import type { ImportPlanEndpoint, ImportPlanFolder } from '@/lib/importPostman'

const FOLDERS: ImportPlanFolder[] = [
  { _id: 'f1', name: 'Auth', parentId: null, depth: 0 },
  { _id: 'f2', name: 'Tokens', parentId: 'f1', depth: 1 },
]

function ep(_id: string, name: string, folderId: string | null): ImportPlanEndpoint {
  return {
    _id,
    name,
    method: 'GET',
    path: `/${name}`,
    authType: 'inherit',
    authConfig: null,
    folderId,
    dtoFields: [],
    resourceFields: [],
    examples: [],
    headers: null,
    pathParams: null,
    body: null,
    bodyMode: null,
  }
}

const ENDPOINTS: ImportPlanEndpoint[] = [
  ep('e1', 'login', 'f1'),
  ep('e2', 'refresh', 'f2'),
  ep('e3', 'health', null),
]

// Stateful wrapper so a click round-trips through onChange -> re-render, matching how
// ImportPreviewDialog actually wires this component up (its own `selectedEndpointIds`
// state), instead of testing a component that never re-renders on its own callback.
function StatefulTree({ initial }: { initial: Set<string> }) {
  const [selected, setSelected] = useState(initial)
  return (
    <PostmanImportTree folders={FOLDERS} endpoints={ENDPOINTS} selectedIds={selected} onChange={setSelected} />
  )
}

describe('PostmanImportTree', () => {
  it('renders every folder and endpoint from the plan', () => {
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)

    expect(screen.getByText('Auth')).toBeInTheDocument()
    expect(screen.getByText('Tokens')).toBeInTheDocument()
    expect(screen.getByText('/login')).toBeInTheDocument()
    expect(screen.getByText('/refresh')).toBeInTheDocument()
    expect(screen.getByText('/health')).toBeInTheDocument()
  })

  it('shows the top select-all checkbox as checked when every endpoint is selected', () => {
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)
    expect(screen.getByRole('checkbox', { name: 'Deselect all endpoints' })).toBeChecked()
    expect(screen.getByText('3 of 3 endpoints selected')).toBeInTheDocument()
  })

  it('unchecking a single endpoint deselects only that endpoint', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)

    await user.click(screen.getByRole('checkbox', { name: 'GET /login' }))

    expect(screen.getByRole('checkbox', { name: 'GET /login' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'GET /refresh' })).toBeChecked()
    expect(screen.getByText('2 of 3 endpoints selected')).toBeInTheDocument()
  })

  it('marks a folder indeterminate when only some of its descendants are selected', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)

    // Deselect the nested "Tokens" folder's only endpoint — "Auth" (its parent) still
    // has "login" selected directly, so Auth should read as partially selected.
    await user.click(screen.getByRole('checkbox', { name: 'GET /refresh' }))

    const authCheckbox = screen.getByRole('checkbox', { name: 'Auth folder' })
    expect(authCheckbox).not.toBeChecked()
    expect(authCheckbox).toHaveAttribute('data-indeterminate')
  })

  it('checking a folder selects every endpoint nested underneath it', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set(['e3'])} />)

    await user.click(screen.getByRole('checkbox', { name: 'Auth folder' }))

    expect(screen.getByRole('checkbox', { name: 'GET /login' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'GET /refresh' })).toBeChecked()
    expect(screen.getByText('3 of 3 endpoints selected')).toBeInTheDocument()
  })

  it('clicking the top checkbox toggles every endpoint at once', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)

    await user.click(screen.getByRole('checkbox', { name: 'Deselect all endpoints' }))

    expect(screen.getByText('0 of 3 endpoints selected')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'GET /login' })).not.toBeChecked()
  })

  it('shows an empty-state message when the collection has no endpoints', () => {
    render(<PostmanImportTree folders={[]} endpoints={[]} selectedIds={new Set()} onChange={() => {}} />)
    expect(screen.getByText('No endpoints found in this collection.')).toBeInTheDocument()
  })
})
