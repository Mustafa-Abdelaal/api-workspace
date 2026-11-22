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
    inheritsCollectionAuth: false,
    description: null,
    queryParams: null,
    folderId,
    dtoFields: [],
    resourceFields: [],
    examples: [],
    headers: null,
    pathParams: null,
    body: null,
    bodyMode: null,
    postmanItemId: _id,
    matchPath: `/${name}`,
    fieldNotes: {},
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

  it('shows a muted label beside the folders and endpoints it is given, and none elsewhere', () => {
    const labels = new Map([['f2', 'Tenant API'], ['e3', 'Everything else']])
    render(<PostmanImportTree folders={FOLDERS} endpoints={ENDPOINTS} selectedIds={new Set()} onChange={() => {}} rowLabels={labels} />)

    expect(screen.getByText('Tenant API')).toBeInTheDocument()
    expect(screen.getByText('Everything else')).toBeInTheDocument()
    expect(screen.getAllByText(/Tenant API|Everything else/)).toHaveLength(2)
  })

  it('reads from <Area> once the labelled row is ticked, and ties the label to its checkbox', async () => {
    const labels = new Map([['e3', 'Tenant API']])
    const user = userEvent.setup()
    function Tree() {
      const [selected, setSelected] = useState(new Set<string>())
      return <PostmanImportTree folders={FOLDERS} endpoints={ENDPOINTS} selectedIds={selected} onChange={setSelected} rowLabels={labels} />
    }
    render(<Tree />)

    const box = screen.getByRole('checkbox', { name: 'GET health' })
    expect(box).toHaveAccessibleDescription('Tenant API')
    await user.click(box)
    expect(box).toHaveAccessibleDescription('from Tenant API')
    expect(screen.getByText('from Tenant API')).toBeInTheDocument()
  })

  it('shows the top select-all checkbox as checked when every endpoint is selected', () => {
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)
    expect(screen.getByRole('checkbox', { name: 'Deselect all endpoints' })).toBeChecked()
    expect(screen.getByText('3 of 3 endpoints selected')).toBeInTheDocument()
  })

  it('unchecking a single endpoint deselects only that endpoint', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)

    await user.click(screen.getByRole('checkbox', { name: 'GET login' }))

    expect(screen.getByRole('checkbox', { name: 'GET login' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'GET refresh' })).toBeChecked()
    expect(screen.getByText('2 of 3 endpoints selected')).toBeInTheDocument()
  })

  it('marks a folder indeterminate when only some of its descendants are selected', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)

    // Deselect the nested "Tokens" folder's only endpoint — "Auth" (its parent) still
    // has "login" selected directly, so Auth should read as partially selected.
    await user.click(screen.getByRole('checkbox', { name: 'GET refresh' }))

    const authCheckbox = screen.getByRole('checkbox', { name: 'Auth folder' })
    expect(authCheckbox).not.toBeChecked()
    expect(authCheckbox).toHaveAttribute('data-indeterminate')
  })

  it('checking a folder selects every endpoint nested underneath it', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set(['e3'])} />)

    await user.click(screen.getByRole('checkbox', { name: 'Auth folder' }))

    expect(screen.getByRole('checkbox', { name: 'GET login' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'GET refresh' })).toBeChecked()
    expect(screen.getByText('3 of 3 endpoints selected')).toBeInTheDocument()
  })

  it('clicking the top checkbox toggles every endpoint at once', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)

    await user.click(screen.getByRole('checkbox', { name: 'Deselect all endpoints' }))

    expect(screen.getByText('0 of 3 endpoints selected')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'GET login' })).not.toBeChecked()
  })

  it('shows an empty-state message when the collection has no endpoints', () => {
    render(<PostmanImportTree folders={[]} endpoints={[]} selectedIds={new Set()} onChange={() => {}} />)
    expect(screen.getByText('No endpoints found in this collection.')).toBeInTheDocument()
  })

  it('search filters to endpoints matching the query by fuzzy name/path, hiding non-matching siblings', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)

    await user.type(screen.getByRole('textbox', { name: /search endpoints/i }), 'login')

    expect(screen.getByText('/login')).toBeInTheDocument()
    expect(screen.queryByText('/refresh')).not.toBeInTheDocument()
    expect(screen.queryByText('/health')).not.toBeInTheDocument()
    // "Tokens" (the nested folder holding only /refresh) has no match, so it's hidden too —
    // "Auth" (which does have a match) stays visible.
    expect(screen.getByText('Auth')).toBeInTheDocument()
    expect(screen.queryByText('Tokens')).not.toBeInTheDocument()
    // The header keeps reporting the true, full-set count (3 of 3) — filtering to 1 match
    // must never make it read "1 of 1 selected" (reported as actively misleading when a
    // 90-of-100 selection filtered down to 2 matches suddenly read "2 of 2 selected",
    // 2026-09-15). The match count is a separate, clearly-secondary "shown" qualifier.
    expect(screen.getByText('3 of 3 endpoints selected')).toBeInTheDocument()
    expect(screen.getByText('· 1 shown')).toBeInTheDocument()
  })

  it('a folder’s count follows the search: 1/1 while only login shows, 2/2 again once the search is cleared', async () => {
    const user = userEvent.setup()
    // Auth (f1) has 2 real descendants: its own "login" endpoint plus "refresh" nested
    // under its "Tokens" child folder. Both are selected.
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)

    await user.type(screen.getByRole('textbox', { name: /search endpoints/i }), 'login')

    // Only "login" matches and is shown, so Auth's badge follows the search: 1/1.
    expect(screen.getByText('1/1')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear search' }))

    // Search cleared: back to the full descendant count 2/2.
    expect(screen.getByText('2/2')).toBeInTheDocument()
  })

  it('ticking a folder while searching selects only the endpoints the search shows', async () => {
    const user = userEvent.setup()
    // Start with e1 and e2 unselected.
    render(<StatefulTree initial={new Set(['e3'])} />)

    await user.type(screen.getByRole('textbox', { name: /search endpoints/i }), 'login')

    await user.click(screen.getByRole('checkbox', { name: 'Auth folder' }))

    // Only the shown endpoint (e1) is selected; the hidden one (e2) stays unselected.
    expect(screen.getByRole('checkbox', { name: 'GET login' })).toBeChecked()
    // e2 is hidden by the search, but its selection state is unchanged (unselected).
    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getByRole('checkbox', { name: 'GET refresh' })).not.toBeChecked()
  })

  it('shows a no-match message, clearable from the search box, when nothing matches', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)

    await user.type(screen.getByRole('textbox', { name: /search endpoints/i }), 'zzznomatch')
    expect(screen.getByText(/No endpoints match/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getByText('/login')).toBeInTheDocument()
  })

  it('a search that matches nothing does not touch the underlying selection', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)

    await user.type(screen.getByRole('textbox', { name: /search endpoints/i }), 'zzznomatch')
    await user.click(screen.getByRole('button', { name: 'Clear search' }))

    expect(screen.getByText('3 of 3 endpoints selected')).toBeInTheDocument()
  })

  it('clearing the search restores the full tree, preserving selections made while filtered', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set(['e1', 'e3'])} />)

    await user.type(screen.getByRole('textbox', { name: /search endpoints/i }), 'refresh')
    await user.click(screen.getByRole('checkbox', { name: 'GET refresh' }))

    await user.click(screen.getByRole('button', { name: 'Clear search' }))

    expect(screen.getByText('3 of 3 endpoints selected')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'GET login' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'GET refresh' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'GET health' })).toBeChecked()
  })

  it('the top checkbox always toggles every endpoint, even while a search is narrowing what’s shown', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)

    await user.type(screen.getByRole('textbox', { name: /search endpoints/i }), 'login')
    await user.click(screen.getByRole('checkbox', { name: 'Deselect all endpoints' }))
    // Unchecking the top box while only "login" is visible still deselects everything —
    // the master checkbox's scope never changes with the filter.
    expect(screen.getByText('0 of 3 endpoints selected')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getByRole('checkbox', { name: 'GET login' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'GET refresh' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'GET health' })).not.toBeChecked()
  })

  it('Collapse all hides every folder’s contents and Expand all restores them, without touching selection', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)

    await user.click(screen.getByRole('button', { name: 'Collapse all folders' }))
    expect(screen.queryByText('/login')).not.toBeInTheDocument()
    expect(screen.queryByText('/refresh')).not.toBeInTheDocument()
    expect(screen.getByText('3 of 3 endpoints selected')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Expand all folders' }))
    expect(screen.getByText('/login')).toBeInTheDocument()
    expect(screen.getByText('/refresh')).toBeInTheDocument()
  })

  it('Collapse all followed by manually re-expanding one folder does not re-expand its siblings', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set(['e1', 'e2', 'e3'])} />)

    await user.click(screen.getByRole('button', { name: 'Collapse all folders' }))
    await user.click(screen.getByRole('button', { name: 'Expand Auth' }))

    // Auth is back open (down to its nested Tokens folder), but Tokens itself is still
    // collapsed from the Collapse-all click — expanding a parent doesn't force its own
    // children back open too.
    expect(screen.getByText('Tokens')).toBeInTheDocument()
    expect(screen.queryByText('/refresh')).not.toBeInTheDocument()
  })

  it('shows name and path as separate elements with path title', () => {
    const customEndpoints = [
      ep('e1', 'login', 'f1'),
      ep('e2', 'refresh', 'f2'),
    ]
    render(<PostmanImportTree folders={FOLDERS} endpoints={customEndpoints} selectedIds={new Set()} onChange={() => {}} />)

    // The name span should show "login"
    expect(screen.getByText('login')).toBeInTheDocument()
    // The path span should show "/login" with title="/login"
    const pathSpan = screen.getByText('/login')
    expect(pathSpan).toHaveAttribute('title', '/login')
    // The name should not be in the path span (different elements)
    const nameSpans = screen.getAllByText('login')
    expect(nameSpans.length).toBeGreaterThanOrEqual(1)
  })

  it('distinguishes two endpoints with the same name but different paths', () => {
    const customEndpoints = [
      { ...ep('e1', 'report', 'f1'), path: '/sales/report' },
      { ...ep('e2', 'report', 'f2'), path: '/analytics/report' },
    ]
    render(<PostmanImportTree folders={FOLDERS} endpoints={customEndpoints} selectedIds={new Set()} onChange={() => {}} />)

    // Both show the name "report"
    expect(screen.getAllByText('report')).toHaveLength(2)
    // But paths are different and both visible
    expect(screen.getByText('/sales/report')).toBeInTheDocument()
    expect(screen.getByText('/analytics/report')).toBeInTheDocument()
  })

  it('falls back to path when name is empty', () => {
    const customEndpoints = [
      { ...ep('e1', '', 'f1'), path: '/empty-name' },
    ]
    render(<PostmanImportTree folders={FOLDERS} endpoints={customEndpoints} selectedIds={new Set()} onChange={() => {}} />)

    // The row shows the path as the primary text
    expect(screen.getByText('/empty-name')).toBeInTheDocument()
    // Checkbox label uses the path since name is empty
    expect(screen.getByRole('checkbox', { name: 'GET /empty-name' })).toBeInTheDocument()
  })

  it('folder chevron has aria-expanded and toggles; container is a group', async () => {
    const user = userEvent.setup()
    render(<StatefulTree initial={new Set()} />)

    // The container is a group with the correct label
    expect(screen.getByRole('group', { name: 'Collection contents' })).toBeInTheDocument()

    // The Auth folder chevron starts expanded (aria-expanded="true")
    const authChevron = screen.getByRole('button', { name: 'Collapse Auth' })
    expect(authChevron).toHaveAttribute('aria-expanded', 'true')

    // Click to collapse
    await user.click(authChevron)

    // Now it shows as expanded (button label changes to "Expand Auth") and aria-expanded="false"
    const expandAuth = screen.getByRole('button', { name: 'Expand Auth' })
    expect(expandAuth).toHaveAttribute('aria-expanded', 'false')

    // Click to expand again
    await user.click(expandAuth)
    const collapseAuth = screen.getByRole('button', { name: 'Collapse Auth' })
    expect(collapseAuth).toHaveAttribute('aria-expanded', 'true')
  })

  it('aligns endpoint spacer with folder chevron (both w-6)', () => {
    // Render a folder with one endpoint
    render(<StatefulTree initial={new Set()} />)

    // The folder chevron (expand/collapse button) should have w-6 class
    const folderChevron = screen.getByRole('button', { name: 'Collapse Auth' })
    expect(folderChevron).toHaveClass('w-6')

    // The endpoint row's aria-hidden spacer should also have w-6 class
    const endpointSpacer = screen.getByRole('checkbox', { name: 'GET login' }).closest('div')?.querySelector('[aria-hidden="true"]')
    expect(endpointSpacer).toHaveClass('w-6')
  })
})
