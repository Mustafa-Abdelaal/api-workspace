import { beforeEach, describe, expect, it, vi } from 'vitest'
import { playEffect } from '@/lib/sakuga'

vi.mock('@/lib/sakuga', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sakuga')>()),
  playEffect: vi.fn(() => Promise.resolve()),
}))
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockProjects, mockUser, mockCreatedProjectId, mockEndpoints, syncedProjectIntegrationsHandler } from '@/test/handlers'
import { ImportPreviewDialog } from './ImportPreviewDialog'
import type { ImportPlan, ImportPlanEndpoint, ImportResult } from '@/lib/importPostman'
import type { Endpoint } from '@/types/endpoint'

const API = 'http://localhost:8000/api'

// The Import button carries the request count ("Import 3 requests") for a collection with requests.
const IMPORT_BUTTON = /^Import( \d+ requests?)?$/

// ── Mock importPostman module ─────────────────────────────────────────────────
// Re-export detectFileType from the real module so file-type routing still works;
// mock only buildImportPlan and executeImport to control orchestration.

vi.mock('@/lib/importPostman', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/importPostman')>()
  return {
    ...actual,
    buildImportPlan: vi.fn(),
    executeImport: vi.fn(),
  }
})

import { authChangeText, buildImportPlan, executeImport, IMPORT_CHANGE_TEXT, methodChangeText } from '@/lib/importPostman'

vi.mock('@/lib/enrichPostman', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/enrichPostman')>()
  return { ...actual, executeEnrich: vi.fn() }
})

import { executeEnrich } from '@/lib/enrichPostman'
import type { EnrichResult } from '@/lib/enrichPostman'

// ── Fixtures ──────────────────────────────────────────────────────────────────

const V21_SCHEMA = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'

// Content that detectFileType (real impl) correctly identifies as 'collection'
const VALID_COLLECTION_CONTENT = JSON.stringify({
  info: { name: 'Pet Store', schema: V21_SCHEMA },
  item: [],
})

// Content that detectFileType correctly identifies as 'environment'
const ENV_ONLY_CONTENT = JSON.stringify({ values: [{ key: 'host', value: 'x', enabled: true }] })

const MOCK_PLAN: ImportPlan = {
  collectionName: 'Pet Store',
  collectionDescription: null,
  folders: [],
  endpoints: [],
  collectionVariables: [],
  environments: [],
  globalVariables: [],
  baseUrl: null,
  collectionAuth: null,
  baseUrlVariableKey: null,
  hostVariable: null,
  changes: [],
  flattenedFolderCount: 0,
}

function planEndpoint(id: string, name: string, method: ImportPlanEndpoint['method'] = 'GET', path = `/${name.toLowerCase()}`): ImportPlanEndpoint {
  return { _id: id, name, method, path, authType: 'inherit', authConfig: null, inheritsCollectionAuth: false, description: null, queryParams: null, folderId: null, dtoFields: [], resourceFields: [], examples: [], headers: null, pathParams: null, body: null, bodyMode: null, postmanItemId: id, matchPath: path, fieldNotes: {} }
}

const CHANGES_PLAN: ImportPlan = {
  ...MOCK_PLAN,
  endpoints: [planEndpoint('e1', 'Login', 'POST'), planEndpoint('e2', 'Health'), planEndpoint('e3', 'Legacy')],
  changes: [
    { group: 'dropped', what: "The collection's description isn't imported.", subject: 'Pet Store', endpointId: null, folderId: null },
    { group: 'dropped', what: IMPORT_CHANGE_TEXT.testScript, subject: 'Login', endpointId: 'e1', folderId: null },
    { group: 'changed', what: methodChangeText('HEAD'), subject: 'Health', endpointId: 'e2', folderId: null },
    { group: 'changed', what: authChangeText('digest'), subject: 'Legacy', endpointId: 'e3', folderId: null },
    { group: 'caveat', what: IMPORT_CHANGE_TEXT.folderAuth, subject: 'Login', endpointId: 'e1', folderId: null },
  ],
}

const MOCK_RESULT: ImportResult = {
  projectId: mockCreatedProjectId,
  folderCount: 2,
  endpointCount: 5,
  dtoCount: 3,
  resourceCount: 2,
  exampleCount: 4,
  variableCount: 1,
  collectionVariableTarget: null,
  collectionVariableFailedNames: [],
  firstEndpointId: 'ep-imported-1',
  skippedEndpointCount: 0,
  placeholderVariableCount: 0,
  placeholderVariableTarget: null,
  placeholderFailedNames: [],
  placeholderUncheckedNames: [],
  environments: [],
  selectedEnvironmentId: null,
  baseUrlFollows: null,
  baseUrlKept: null,
  secretOverrideCount: 0,
  secretOverrideFailedNames: [],
  globalVariableCount: 0,
  globalVariableFailedNames: [],
  changes: [],
}

const ENV_PLAN: ImportPlan = {
  ...MOCK_PLAN,
  collectionName: null,
  environments: [
    { name: 'Staging', variables: [{ key: 'host', value: 'x' }] },
    { name: 'Production', variables: [{ key: 'host', value: 'y' }, { key: 'token', value: 't' }] },
  ],
}

function makeFileList(name = 'collection.json', content = VALID_COLLECTION_CONTENT): File[] {
  return [new File([content], name, { type: 'application/json' })]
}

function renderDialog(open = true, files: File[] | null = makeFileList()) {
  const onOpenChange = vi.fn()
  const result = renderWithProviders(
    <ImportPreviewDialog open={open} onOpenChange={onOpenChange} initialFiles={files} />,
  )
  return { ...result, onOpenChange }
}

// ── Setup ──────────────────────────────────────────────────────────────────────

beforeEach(() => {
  resetUIStore()
  useAuthStore.setState({ token: 'test-token', user: mockUser })
  // Reset implementations + call counts between every test to prevent bleed
  vi.resetAllMocks()
  vi.mocked(buildImportPlan).mockReturnValue(MOCK_PLAN)
  vi.mocked(executeImport).mockResolvedValue(MOCK_RESULT)
  server.use(
    http.get(`${API}/projects`, ({ request }) => {
      const auth = request.headers.get('Authorization')
      if (!auth?.startsWith('Bearer ')) {
        return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
      }
      return HttpResponse.json({ data: mockProjects })
    }),
  )
})

// ── 1. Preview state ──────────────────────────────────────────────────────────

describe('preview state', () => {
  it('renders the dialog title', async () => {
    renderDialog()
    await waitFor(() => {
      expect(screen.getByText('Import Postman Collection')).toBeInTheDocument()
    })
  })

  it('can be resized and maximized', async () => {
    renderDialog()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Maximize' })).toBeInTheDocument()
    })
    const popup = screen.getByRole('dialog')
    expect(popup.querySelectorAll('[data-slot="dialog-resize-handle"]')).toHaveLength(8)
  })

  it('shows parsed counts after files are read', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({
      ...MOCK_PLAN,
      folders: [{ _id: 'f1', name: 'Auth', parentId: null, depth: 0 }],
      endpoints: [
        { _id: 'e1', name: 'Login', method: 'POST', path: '/login', authType: 'none', authConfig: null, inheritsCollectionAuth: false, description: null, queryParams: null, folderId: 'f1', dtoFields: [], resourceFields: [], examples: [], headers: null, pathParams: null, body: null, bodyMode: null, postmanItemId: 'e1', matchPath: '/login', fieldNotes: {} },
      ],
      collectionVariables: [{ key: 'base', value: 'x' }],
    })

    renderDialog()

    // Folders = 1, Endpoints = 1, Examples = 0, Variables = 1
    await waitFor(() => {
      const labels = screen.getAllByText('Folders')
      expect(labels.length).toBeGreaterThan(0)
    })
    // The count chips show the numbers; folders and endpoints both = 1
    const ones = screen.getAllByText('1')
    expect(ones.length).toBeGreaterThanOrEqual(2)
  })

  it('shows the max nesting depth when the plan has folders', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({
      ...MOCK_PLAN,
      folders: [
        { _id: 'f1', name: 'Payments', parentId: null, depth: 0 },
        { _id: 'f2', name: 'Providers', parentId: 'f1', depth: 1 },
        { _id: 'f3', name: 'Stripe', parentId: 'f2', depth: 2 },
      ],
    })

    renderDialog()

    // Deepest folder is at depth=2 (0-indexed) → 3 real levels
    await waitFor(() => {
      expect(screen.getByText(/nested up to 3 levels deep/i)).toBeInTheDocument()
    })
  })

  it('does not show a depth line when the plan has no folders', async () => {
    renderDialog()
    await waitFor(() => screen.getByText('Import Postman Collection'))
    expect(screen.queryByText(/nested up to/i)).not.toBeInTheDocument()
  })

  it('drops the "nothing is flattened" claim when folders were flattened by the depth cap', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({
      ...MOCK_PLAN,
      folders: [{ _id: 'f1', name: 'Payments', parentId: null, depth: 0 }],
      flattenedFolderCount: 5,
    })

    renderDialog()

    await waitFor(() => {
      expect(screen.getByText(/nested up to 1 level deep\./i)).toBeInTheDocument()
    })
    expect(screen.queryByText(/nothing is flattened/i)).not.toBeInTheDocument()
  })

  it('shows a depth-cap warning banner when folders were flattened', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({
      ...MOCK_PLAN,
      folders: [{ _id: 'f1', name: 'Payments', parentId: null, depth: 0 }],
      flattenedFolderCount: 5,
    })

    renderDialog()

    await waitFor(() => {
      expect(screen.getByText(/5 folders nested beyond the 20-level limit were flattened/i)).toBeInTheDocument()
    })
  })

  it('shows no depth-cap warning banner when no folders were flattened', async () => {
    renderDialog()
    await waitFor(() => screen.getByText('Import Postman Collection'))
    expect(screen.queryByText(/flattened into its deepest allowed parent/i)).not.toBeInTheDocument()
  })

  it('lists what the import drops and changes, grouped, with the requests it happens to', async () => {
    vi.mocked(buildImportPlan).mockReturnValue(CHANGES_PLAN)

    renderDialog()

    const report = await screen.findByRole('region', { name: 'What changes' })
    expect(within(report).getByRole('list', { name: 'Dropped' })).toHaveTextContent(/Test scripts aren't imported.*Login/)
    expect(within(report).getByRole('list', { name: 'Changed' })).toHaveTextContent(/HEAD imports as GET.*Health/)
    expect(within(report).getByRole('list', { name: 'Changed' })).toHaveTextContent(/Digest auth imports as Inherit from Project.*Legacy/)
    expect(within(report).getByRole('list', { name: 'Kept with a caveat' })).toHaveTextContent(/Folder auth is copied.*Login/)
    expect(within(report).getByText(/The collection's description isn't imported/)).toBeInTheDocument()
  })

  it('shows five requests per line and the rest on "and N more"', async () => {
    const names = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7']
    vi.mocked(buildImportPlan).mockReturnValue({
      ...MOCK_PLAN,
      endpoints: names.map((name) => planEndpoint(name, name)),
      changes: names.map((name) => ({ group: 'dropped' as const, what: 'Test scripts aren\'t imported.', subject: name, endpointId: name, folderId: null })),
    })
    const user = userEvent.setup()

    renderDialog()

    const more = await screen.findByRole('button', { name: 'and 2 more' })
    expect(screen.getByText(/A1, A2, A3, A4, A5/)).toBeInTheDocument()
    const report = screen.getByRole('region', { name: 'What changes' })
    expect(within(report).queryByText(/A6/)).not.toBeInTheDocument()
    await user.click(more)
    expect(within(report).getByText(/A1, A2, A3, A4, A5, A6, A7/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show fewer' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('leaves out the changes of a request the user unchecks', async () => {
    vi.mocked(buildImportPlan).mockReturnValue(CHANGES_PLAN)
    const user = userEvent.setup()

    renderDialog()

    await screen.findByText(/HEAD imports as GET/)
    await user.click(screen.getByRole('checkbox', { name: 'GET Health' }))
    expect(screen.queryByText(/HEAD imports as GET/)).not.toBeInTheDocument()
    expect(screen.getByText(/Test scripts aren't imported/)).toBeInTheDocument()
  })

  it('copies the list as plain text, grouped', async () => {
    vi.mocked(buildImportPlan).mockReturnValue(CHANGES_PLAN)
    const user = userEvent.setup()
    // After setup(), which installs its own clipboard stub.
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    renderDialog()

    await user.click(await screen.findByRole('button', { name: 'Copy list' }))
    const text = writeText.mock.calls[0][0] as string
    expect(text).toMatch(/^What changes — Pet Store\n\nDropped\n- The collection's description isn't imported\.\n {2}Pet Store\n- Test scripts/)
    expect(text).toContain('- HEAD imports as GET — Postboy has no HEAD method.\n  Health')
    expect(text.indexOf('Dropped')).toBeLessThan(text.indexOf('Changed'))
    expect(text.indexOf('Changed')).toBeLessThan(text.indexOf('Kept with a caveat'))
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
  })

  it('shows no report when nothing changes', async () => {
    renderDialog()

    await waitFor(() => {
      expect(screen.getByLabelText('Project name')).toBeInTheDocument()
    })
    expect(screen.queryByRole('region', { name: 'What changes' })).not.toBeInTheDocument()
  })

  it('shows the project name input pre-filled with collection name', async () => {
    renderDialog()

    await waitFor(() => {
      expect(screen.getByLabelText('Project name')).toHaveValue('Pet Store')
    })
  })

  it('Import button is disabled when project name is empty', async () => {
    const user = userEvent.setup()
    renderDialog()

    await waitFor(() => {
      expect(screen.getByLabelText('Project name')).toBeInTheDocument()
    })

    await user.clear(screen.getByLabelText('Project name'))

    expect(screen.getByRole('button', { name: IMPORT_BUTTON })).toBeDisabled()
  })

  it('Import button is enabled when project name is filled', async () => {
    renderDialog()

    await waitFor(() => {
      expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled()
    })
  })

  it('does not render when open=false', () => {
    renderDialog(false, null)
    expect(screen.queryByText('Import Postman Collection')).not.toBeInTheDocument()
  })

  it('imports without creating resources by default (checkbox unchecked)', async () => {
    const user = userEvent.setup()
    renderDialog()

    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    expect(screen.getByRole('checkbox', { name: /create resources from example responses/i })).not.toBeChecked()

    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))

    await waitFor(() =>
      expect(executeImport).toHaveBeenCalledWith(
        MOCK_PLAN,
        expect.anything(),
        expect.anything(),
        { createResources: false, skipDuplicateEndpoints: false },
      ),
    )
  })

  it('imports with resource creation once the checkbox is checked', async () => {
    const user = userEvent.setup()
    renderDialog()

    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await user.click(screen.getByRole('checkbox', { name: /create resources from example responses/i }))
    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))

    await waitFor(() =>
      expect(executeImport).toHaveBeenCalledWith(
        MOCK_PLAN,
        expect.anything(),
        expect.anything(),
        { createResources: true, skipDuplicateEndpoints: false },
      ),
    )
  })
})

// ── 1b. Ignore duplicate endpoints ────────────────────────────────────────────

describe('ignore duplicate endpoints', () => {
  async function chooseExistingProject(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('combobox', { name: 'Destination' }))
    await user.click(await screen.findByRole('option', { name: 'Add to existing project' }))
    await user.click(screen.getByRole('combobox', { name: 'Existing project' }))
    await user.click(await screen.findByRole('option', { name: mockProjects[0].name }))
  }

  it('is not offered when creating a new project', async () => {
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    expect(screen.queryByRole('checkbox', { name: /ignore duplicate endpoints/i })).not.toBeInTheDocument()
  })

  it('is offered, ticked, once importing into an existing project', async () => {
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)

    expect(screen.getByRole('checkbox', { name: /ignore duplicate endpoints/i })).toBeChecked()
    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))
    await waitFor(() =>
      expect(executeImport).toHaveBeenCalledWith(
        MOCK_PLAN,
        { mode: 'existing', projectId: mockProjects[0].id },
        expect.anything(),
        { createResources: false, skipDuplicateEndpoints: true },
      ),
    )
  })

  it('passes the option through when checked and reports the skipped count', async () => {
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, skippedEndpointCount: 7 })
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)

    expect(screen.getByRole('checkbox', { name: /ignore duplicate endpoints/i })).toBeChecked()
    expect(screen.getByText(/duplicates are left as they are/i)).toBeInTheDocument()
    vi.mocked(playEffect).mockClear()
    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))

    await waitFor(() =>
      expect(executeImport).toHaveBeenCalledWith(
        MOCK_PLAN,
        { mode: 'existing', projectId: mockProjects[0].id },
        expect.anything(),
        { createResources: false, skipDuplicateEndpoints: true },
      ),
    )
    await waitFor(() => expect(screen.getByText('Import complete')).toBeInTheDocument())
    expect(screen.getByText('Duplicates skipped')).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument()
    await waitFor(() => expect(vi.mocked(playEffect).mock.calls.filter((call) => call[1] === 'import-done')).toHaveLength(1))
  })

  it('does not apply the option after switching back to a new project', async () => {
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)
    await user.click(screen.getByText('Ignore duplicate endpoints'))

    await user.click(screen.getByRole('combobox', { name: 'Destination' }))
    await user.click(await screen.findByRole('option', { name: 'Create new project' }))
    expect(screen.queryByRole('checkbox', { name: /ignore duplicate endpoints/i })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))

    await waitFor(() =>
      expect(executeImport).toHaveBeenCalledWith(
        MOCK_PLAN,
        expect.objectContaining({ mode: 'new' }),
        expect.anything(),
        { createResources: false, skipDuplicateEndpoints: false },
      ),
    )
  })
})

// ── 2. Parse error state ──────────────────────────────────────────────────────

// ── Enrich synced endpoints (ADR 038 §6) ──────────────────────────────────────

describe('enrich synced endpoints', () => {
  function syncedEndpoint(id: string, name: string, sourcePath: string, method: Endpoint['method'] = 'GET', over: Partial<Endpoint> = {}): Endpoint {
    return {
      ...mockEndpoints[0],
      id,
      project_id: mockProjects[0].id,
      method,
      path: sourcePath.replace(/\{\}/g, '{id}'),
      name,
      source: { key: `${method} ${sourcePath}`, removed_at: null },
      ...over,
    }
  }

  const ENRICH_PLAN: ImportPlan = {
    ...MOCK_PLAN,
    endpoints: [
      { ...planEndpoint('p-search', 'Search', 'GET', '/api/v1/items/search'), matchPath: '/api/v1/items/search', description: 'Finds items' },
      { ...planEndpoint('p-thing', 'One thing', 'GET', '/things/{{id}}'), matchPath: '/things/{{id}}' },
      { ...planEndpoint('p-orphan', 'Orphan', 'GET', '/api/v1/nothing'), matchPath: '/api/v1/nothing' },
      { ...planEndpoint('p-orphan2', 'Second orphan', 'GET', '/api/v1/other'), matchPath: '/api/v1/other' },
    ],
  }

  const ENRICH_RESULT: EnrichResult = {
    enrichedCount: 1,
    exampleCreatedCount: 2,
    exampleUpdatedCount: 1,
    maskedExampleCount: 1,
    credentialCount: 2,
    keptBodyNames: [],
    failed: [],
    collectionVariableCount: 0,
    collectionVariableFailedNames: [],
  }

  function serveSynced(searchOver: Partial<Endpoint> = {}) {
    server.use(
      syncedProjectIntegrationsHandler(),
      http.get(`${API}/projects/:projectId/endpoints`, () =>
        HttpResponse.json({
          data: [
            syncedEndpoint('e-search', 'Item search', '/{}/api/v1/items/search', 'GET', searchOver),
            syncedEndpoint('e-v1', 'Thing v1', '/{}/v1/things/{}'),
            syncedEndpoint('e-v2', 'Thing v2', '/{}/v2/things/{}'),
          ],
        }),
      ),
    )
  }

  async function chooseExistingProject(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('combobox', { name: 'Destination' }))
    await user.click(await screen.findByRole('option', { name: 'Add to existing project' }))
    await user.click(screen.getByRole('combobox', { name: 'Existing project' }))
    await user.click(await screen.findByRole('option', { name: mockProjects[0].name }))
  }

  beforeEach(() => {
    vi.mocked(buildImportPlan).mockReturnValue(ENRICH_PLAN)
    vi.mocked(executeEnrich).mockResolvedValue(ENRICH_RESULT)
  })

  it('is not offered for a project without an integration', async () => {
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)

    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    expect(screen.queryByRole('checkbox', { name: /enrich synced endpoints/i })).not.toBeInTheDocument()
  })

  it('cannot import until it knows whether the project is synced', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => { release = resolve })
    server.use(
      http.get(`${API}/projects/:projectId/integrations`, async () => {
        await gate
        return HttpResponse.json({ data: [] })
      }),
    )
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)

    expect(screen.getByRole('button', { name: IMPORT_BUTTON })).toBeDisabled()
    expect(screen.getByText(/checking whether this project is synced/i)).toBeInTheDocument()
    release()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    expect(executeImport).not.toHaveBeenCalled()
  })

  it('stays blocked, with a retry, when the integrations cannot be read', async () => {
    server.use(http.get(`${API}/projects/:projectId/integrations`, () => HttpResponse.json({ message: 'Boom' }, { status: 500 })))
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)

    expect(await screen.findByText(/couldn't check whether this project is synced/i, undefined, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: IMPORT_BUTTON })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  }, 10000)

  it('lists matched, pick-a-match and every unmatched request, and creates nothing', async () => {
    serveSynced()
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)

    const matched = await screen.findByRole('region', { name: 'Matched requests' })
    expect(within(matched).getByText('Matched (1)')).toBeInTheDocument()
    expect(within(matched).getByText('Search')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Requests to pick a match for' })).toBeInTheDocument()
    const unmatched = screen.getByRole('region', { name: 'No match, left out' })
    expect(within(unmatched).getByText('Orphan')).toBeInTheDocument()
    expect(within(unmatched).getByText('Second orphan')).toBeInTheDocument()
    expect(within(unmatched).getByRole('button', { name: /copy list/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enrich' })).toBeEnabled()
    expect(screen.queryByText('Select content to import')).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /ignore duplicate endpoints/i })).not.toBeInTheDocument()
  })

  it('says a description replaces the endpoint\'s Team notes', async () => {
    serveSynced({ notes: 'Ours' })
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)

    expect(await screen.findByText(/replaces Team notes/)).toBeInTheDocument()
  })

  it('enriches the matched pairs plus the endpoint chosen for a tie, and never runs the plain import', async () => {
    serveSynced()
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)
    await screen.findByRole('region', { name: 'Requests to pick a match for' })

    await user.click(screen.getByRole('combobox', { name: /one thing/i }))
    await user.click(await screen.findByRole('option', { name: /Thing v2/ }))
    await user.click(screen.getByRole('button', { name: 'Enrich' }))

    await waitFor(() =>
      expect(executeEnrich).toHaveBeenCalledWith(
        ENRICH_PLAN,
        [{ planId: 'p-search', endpointId: 'e-search' }, { planId: 'p-thing', endpointId: 'e-v2' }],
        mockProjects[0].id,
        expect.anything(),
        expect.anything(),
      ),
    )
    expect(executeImport).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getByText('Import complete')).toBeInTheDocument())
    expect(screen.getByText('Examples added')).toBeInTheDocument()
    expect(screen.getByText(/masked as/i)).toBeInTheDocument()
    expect(screen.getByText(/2 credential values .* were left out; the endpoint keeps its own auth and values/)).toBeInTheDocument()
    // The left-out requests repeat on the done screen.
    const leftOut = screen.getByRole('region', { name: 'Left out' })
    expect(within(leftOut).getByText('Orphan')).toBeInTheDocument()
  })

  it('leaves a near-tie request out until the user picks one, and lists it as left out', async () => {
    serveSynced()
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)
    await screen.findByRole('region', { name: 'Requests to pick a match for' })

    await user.click(screen.getByRole('button', { name: 'Enrich' }))

    await waitFor(() =>
      expect(executeEnrich).toHaveBeenCalledWith(ENRICH_PLAN, [{ planId: 'p-search', endpointId: 'e-search' }], mockProjects[0].id, expect.anything(), expect.anything()),
    )
    const leftOut = await screen.findByRole('region', { name: 'Left out' })
    expect(within(leftOut).getByText(/Pick a match: none chosen/)).toBeInTheDocument()
  })

  it('warns when several requests pair to one endpoint, because a re-import adds their examples again', async () => {
    const example = { name: '200 OK', statusCode: 200, responseBody: { ok: true }, responseHeaders: null, responseBodyText: null, requestMethod: 'POST' as const, requestUrl: null, requestHeaders: null, requestQueryParams: null, requestBody: null }
    vi.mocked(buildImportPlan).mockReturnValue({
      ...MOCK_PLAN,
      endpoints: [
        { ...planEndpoint('p-admin', 'Login admin', 'GET', '/api/v1/items/search'), matchPath: '/api/v1/items/search', examples: [example] },
        { ...planEndpoint('p-cashier', 'Login cashier', 'GET', '/api/v1/items/search'), matchPath: '/api/v1/items/search', examples: [example] },
      ],
    })
    serveSynced()
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)

    expect(await screen.findAllByText('2 requests pair to this endpoint; re-importing adds their examples again.')).toHaveLength(2)
    // Unticking one leaves a single request on the endpoint, so the warning goes.
    await user.click(screen.getAllByRole('checkbox', { name: /Login cashier/ })[0])
    expect(screen.queryByText(/requests pair to this endpoint/)).not.toBeInTheDocument()
  })

  it('leaves out a matched request the user unticks, and enriches nothing when all are unticked', async () => {
    serveSynced()
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)
    const matched = await screen.findByRole('region', { name: 'Matched requests' })

    await user.click(within(matched).getByRole('checkbox'))

    expect(screen.getByRole('button', { name: 'Enrich' })).toBeDisabled()
  })

  it('imports the collection as new endpoints once enrich is turned off, preselecting only what had no match', async () => {
    serveSynced()
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)
    await screen.findByRole('region', { name: 'Matched requests' })

    await user.click(screen.getByText('Enrich synced endpoints'))
    expect(screen.queryByRole('region', { name: 'Matched requests' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))

    await waitFor(() => expect(executeImport).toHaveBeenCalled())
    const imported = vi.mocked(executeImport).mock.calls[0][0]
    expect(imported.endpoints.map((e) => e._id).sort()).toEqual(['p-orphan', 'p-orphan2', 'p-thing'])
    expect(executeEnrich).not.toHaveBeenCalled()
  })

  it('cannot enrich when no request matches', async () => {
    server.use(syncedProjectIntegrationsHandler(), http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ data: [] })))
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)

    await screen.findByText('No request matched a synced endpoint.')
    expect(screen.getByRole('button', { name: 'Enrich' })).toBeDisabled()
  })

  it('shows a retry, not an endless spinner, when the endpoints cannot be loaded', async () => {
    server.use(syncedProjectIntegrationsHandler(), http.get(`${API}/projects/:projectId/endpoints`, () => HttpResponse.json({ message: 'Boom' }, { status: 500 })))
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)

    expect(await screen.findByText(/couldn't load the project's endpoints/i, undefined, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByText(/matching requests to synced endpoints/i)).not.toBeInTheDocument()
  }, 10000)

  it('lists a request whose endpoint could not be saved on the done screen', async () => {
    serveSynced()
    vi.mocked(executeEnrich).mockResolvedValue({ ...ENRICH_RESULT, failed: [{ name: 'Search', message: 'Nope' }] })
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)
    await screen.findByRole('region', { name: 'Matched requests' })
    await user.click(screen.getByRole('button', { name: 'Enrich' }))

    expect(await screen.findByText(/couldn't be saved: Search \(Nope\)/)).toBeInTheDocument()
  })
})

describe('parse error state', () => {
  it('shows error message when buildImportPlan throws', async () => {
    vi.mocked(buildImportPlan).mockImplementation(() => {
      throw new Error('Only Postman Collection v2.1 format is supported.')
    })

    renderDialog()

    await waitFor(() => {
      expect(screen.getByText(/v2\.1/i)).toBeInTheDocument()
    })
  })

  it('shows fallback message for non-Error throws', async () => {
    vi.mocked(buildImportPlan).mockImplementation(() => {
      throw 'oops'  // non-Error value — tests the fallback message path
    })

    renderDialog()

    await waitFor(() => {
      expect(screen.getByText(/failed to parse/i)).toBeInTheDocument()
    })
  })

  it('shows an error when no file is a Postman or OpenAPI file', async () => {
    renderDialog(true, makeFileList('other.json', JSON.stringify({ foo: 'bar' })))

    await waitFor(() => {
      expect(screen.getByText(/other\.json isn't a Postman Collection v2\.0 or v2\.1, environment, globals or OpenAPI 3\.x file/i)).toBeInTheDocument()
    })
    // The refusal is announced, not only shown.
    expect(screen.getByRole('alert')).toHaveTextContent(/other\.json isn't a Postman Collection v2\.0 or v2\.1, environment, globals or OpenAPI 3\.x file/i)
    expect(buildImportPlan).not.toHaveBeenCalled()
  })
})

// ── Environment and globals files ─────────────────────────────────────────────

describe('environment and globals files', () => {
  const GLOBALS_CONTENT = JSON.stringify({ _postman_variable_scope: 'globals', values: [{ key: 'g', value: 'v' }] })

  it('passes every environment and globals file to the plan, beside the collection', async () => {
    renderDialog(true, [
      ...makeFileList(),
      ...makeFileList('staging.json', ENV_ONLY_CONTENT),
      ...makeFileList('prod.json', JSON.stringify({ name: 'Prod', values: [] })),
      ...makeFileList('globals.json', GLOBALS_CONTENT),
    ])

    await waitFor(() => expect(buildImportPlan).toHaveBeenCalled())
    const [collection, variableFiles] = vi.mocked(buildImportPlan).mock.calls[0]
    expect(collection).toEqual(JSON.parse(VALID_COLLECTION_CONTENT))
    expect(variableFiles).toEqual([JSON.parse(ENV_ONLY_CONTENT), { name: 'Prod', values: [] }, JSON.parse(GLOBALS_CONTENT)])
  })

  it('accepts environment files alone, listing each one, into the selected project by default', async () => {
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    vi.mocked(buildImportPlan).mockReturnValue(ENV_PLAN)
    const user = userEvent.setup()
    renderDialog(true, makeFileList('env.json', ENV_ONLY_CONTENT))

    await waitFor(() => expect(screen.getByText('Import Postman Environments')).toBeInTheDocument())
    expect(vi.mocked(buildImportPlan).mock.calls[0][0]).toBeNull()
    const list = screen.getByRole('list', { name: 'Environment and globals files' })
    expect(list).toHaveTextContent('Staging1 variable')
    expect(list).toHaveTextContent('Production2 variables')
    expect(screen.queryByText('Detected')).not.toBeInTheDocument()
    expect(screen.queryByText('Create resources from example responses')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))

    await waitFor(() => expect(executeImport).toHaveBeenCalled())
    expect(vi.mocked(executeImport).mock.calls[0][1]).toEqual({ mode: 'existing', projectId: mockProjects[0].id })
  })

  it('imports a globals file alone with no destination', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({ ...MOCK_PLAN, collectionName: null, globalVariables: [{ key: 'g', value: 'v' }] })
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, projectId: null, firstEndpointId: null, globalVariableCount: 1 })
    const user = userEvent.setup()
    renderDialog(true, makeFileList('globals.json', GLOBALS_CONTENT))

    await waitFor(() => expect(screen.getByText('Import Postman Globals')).toBeInTheDocument())
    expect(screen.queryByRole('combobox', { name: 'Destination' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))

    await waitFor(() => expect(screen.getByText('Import complete')).toBeInTheDocument())
    expect(vi.mocked(executeImport).mock.calls[0][1]).toBeNull()
    expect(screen.getByText(/added to your Global variables/i)).toBeInTheDocument()
    expect(screen.queryByText(/The project has been selected/i)).not.toBeInTheDocument()
  })

  it('lists what a globals file alone drops, before and after the import', async () => {
    const changes = [{ group: 'dropped' as const, what: 'Turned-off variables', subject: 'Globals (old)', endpointId: null, folderId: null }]
    vi.mocked(buildImportPlan).mockReturnValue({ ...MOCK_PLAN, collectionName: null, globalVariables: [{ key: 'g', value: 'v' }], changes })
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, projectId: null, firstEndpointId: null, globalVariableCount: 1, changes })
    const user = userEvent.setup()
    renderDialog(true, makeFileList('globals.json', GLOBALS_CONTENT))

    expect(await screen.findByRole('region', { name: 'What changes' })).toHaveTextContent('Globals (old)')

    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))

    expect(await screen.findByRole('region', { name: 'What changed' })).toHaveTextContent('Globals (old)')
  })

  it('counts secret values per environment and says they become personal overrides', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({
      ...ENV_PLAN,
      environments: [{ name: 'Staging', variables: [{ key: 'password', value: 'p', secret: true }, { key: 'host', value: 'h' }] }],
    })
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, secretOverrideCount: 1, secretOverrideFailedNames: ['apiKey'] })
    const user = userEvent.setup()
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    renderDialog(true, makeFileList('env.json', ENV_ONLY_CONTENT))

    await waitFor(() => expect(screen.getByRole('list', { name: 'Environment and globals files' })).toHaveTextContent('Staging2 variables · 1 secret'))
    expect(screen.getByText(/Secret values become your personal overrides/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))

    await waitFor(() => expect(screen.getByText(/1 secret value was saved as your personal override for their environment/)).toBeInTheDocument())
    expect(screen.getByText(/couldn't be saved as your overrides/)).toHaveTextContent('apiKey')
  })

  it("says the Base URL follows each environment's host", async () => {
    vi.mocked(buildImportPlan).mockReturnValue({ ...ENV_PLAN, baseUrl: '{{apiHost}}', hostVariable: 'apiHost' })
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, baseUrlFollows: '{{apiHost}}' })
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    const user = userEvent.setup()
    renderDialog(true, makeFileList('env.json', ENV_ONLY_CONTENT))

    await waitFor(() => expect(screen.getByText(/Each environment's host goes into/)).toHaveTextContent(
      "Each environment's host goes into {{apiHost}}, and the Base URL becomes {{apiHost}} — so Send uses the selected environment's host (an existing project's Base URL changes only while it's empty).",
    ))

    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))

    await waitFor(() => expect(screen.getByText(/so Send uses the selected environment's own host/)).toHaveTextContent('The Base URL is {{apiHost}}'))
  })

  it("says how to follow the environment when an existing project's Base URL was kept", async () => {
    vi.mocked(buildImportPlan).mockReturnValue({ ...ENV_PLAN, baseUrl: '{{apiHost}}', hostVariable: 'apiHost' })
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, baseUrlKept: 'https://staging.example.com' })
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    const user = userEvent.setup()
    renderDialog(true, makeFileList('env.json', ENV_ONLY_CONTENT))
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())

    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))

    await waitFor(() => expect(screen.getByText(/so every environment sends there/)).toHaveTextContent(
      "The project's Base URL stays https://staging.example.com, so every environment sends there — set it to {{apiHost}} in Project Settings to use each environment's own host.",
    ))
  })

  it('selects the imported environment and says which environments were created or filled', async () => {
    vi.mocked(executeImport).mockResolvedValue({
      ...MOCK_RESULT,
      environments: [
        { id: 'env-staging', name: 'Staging', created: true },
        { id: 'env-prod', name: 'Production', created: false },
      ],
      selectedEnvironmentId: 'env-staging',
    })
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())

    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))

    await waitFor(() => expect(screen.getByText('Import complete')).toBeInTheDocument())
    expect(useUIStore.getState().activeEnvironmentId).toBe('env-staging')
    expect(screen.getByText(/Created environment Staging\./)).toBeInTheDocument()
    expect(screen.getByText(/The project already had Production/)).toBeInTheDocument()
    expect(screen.getByText(/Selected environment:/)).toHaveTextContent('Selected environment: Staging.')
  })
})

// ── 3. Progress state ─────────────────────────────────────────────────────────

describe('progress state', () => {
  it('shows progress log region during import', async () => {
    const user = userEvent.setup()

    let resolveImport!: (r: ImportResult) => void
    vi.mocked(executeImport).mockImplementation((_plan, _dest, onStep) => {
      onStep('Created project', 1, 3)
      onStep('Created endpoint "Login"', 2, 3)
      return new Promise((resolve) => { resolveImport = resolve })
    })

    renderDialog()

    await waitFor(() => {
      expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled()
    })
    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))

    await waitFor(() => {
      expect(screen.getByLabelText('Import progress')).toBeInTheDocument()
    })
    expect(screen.getByLabelText('Import progress')).toHaveAttribute('aria-live', 'off')
    expect(screen.getByRole('status')).toHaveTextContent('Importing: 2 of 3')
    expect(screen.getByText(/Created project/)).toBeInTheDocument()
    expect(screen.getByText(/Created endpoint "Login"/)).toBeInTheDocument()

    resolveImport(MOCK_RESULT)
  })

  it('hides the close button during progress', async () => {
    const user = userEvent.setup()

    let resolveImport!: (r: ImportResult) => void
    vi.mocked(executeImport).mockReturnValue(
      new Promise((resolve) => { resolveImport = resolve }),
    )

    renderDialog()

    await waitFor(() => {
      expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled()
    })
    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /^close$/i })).not.toBeInTheDocument()
    })

    // Resolve so no async chains are left pending after the test
    resolveImport(MOCK_RESULT)
  })
})

// ── 4. Done state ─────────────────────────────────────────────────────────────

describe('done state', () => {
  async function runToCompletion() {
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled()
    })
    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))
    await waitFor(() => {
      expect(screen.getByText('Import complete')).toBeInTheDocument()
    })
  }

  it('shows "Import complete" heading', async () => {
    await runToCompletion()
    expect(screen.getByText('Import complete')).toBeInTheDocument()
  })

  it("repeats what changed for the requests the import created, from the import's result", async () => {
    vi.mocked(buildImportPlan).mockReturnValue(CHANGES_PLAN)
    // `Health` was skipped as a duplicate, so the result's report leaves it out.
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, changes: CHANGES_PLAN.changes.filter((c) => c.endpointId !== 'e2') })
    await runToCompletion()
    const report = screen.getByRole('region', { name: 'What changed' })
    expect(within(report).getByText(/Digest auth imports as Inherit/)).toBeInTheDocument()
    expect(within(report).queryByText(/HEAD imports as GET/)).not.toBeInTheDocument()
    expect(within(report).getByRole('button', { name: 'Copy list' })).toBeInTheDocument()
  })

  it('tells same-named requests in different folders apart', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({
      ...MOCK_PLAN,
      folders: [{ _id: 'f1', name: 'Admin', parentId: null, depth: 0 }, { _id: 'f2', name: 'Public', parentId: null, depth: 0 }],
      endpoints: [{ ...planEndpoint('e1', 'Login'), folderId: 'f1' }, { ...planEndpoint('e2', 'Login'), folderId: 'f2' }],
    })
    const changes = ['e1', 'e2'].map((id, i) => ({ group: 'dropped' as const, what: IMPORT_CHANGE_TEXT.testScript, subject: 'Login', endpointId: id, folderId: i === 0 ? 'f1' : 'f2' }))
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, changes })
    await runToCompletion()
    expect(within(screen.getByRole('region', { name: 'What changed' })).getByText('Admin / Login, Public / Login')).toBeInTheDocument()
  })

  it('displays endpoint and DTO counts from the result', async () => {
    await runToCompletion()
    // MOCK_RESULT has endpointCount=5, dtoCount=3
    expect(screen.getByText('5')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
  })

  it('auto-selects the imported project in the Zustand store', async () => {
    await runToCompletion()
    expect(useUIStore.getState().selectedProjectId).toBe(mockCreatedProjectId)
  })

  it('shows Close buttons after completion (dialog X + footer)', async () => {
    await runToCompletion()
    // DialogContent renders an X icon button (sr-only "Close") + the footer renders a Close button
    expect(screen.getAllByRole('button', { name: 'Close' })).toHaveLength(2)
  })

  it('warns when no Base URL was detected for a newly created project', async () => {
    // MOCK_PLAN.baseUrl is null and the default destination mode is 'new'
    await runToCompletion()
    expect(screen.getByText(/No Base URL was detected/i)).toBeInTheDocument()
  })

  it('opens a tab for the first imported endpoint and closes the dialog on click', async () => {
    const user = userEvent.setup()
    await runToCompletion()

    await user.click(screen.getByRole('button', { name: 'Open first endpoint' }))

    expect(useUIStore.getState().activeTabId).toBe('ep-imported-1')
    expect(useUIStore.getState().openTabs.some((t) => t.id === 'ep-imported-1')).toBe(true)
    await waitFor(() => {
      expect(screen.queryByText('Import complete')).not.toBeInTheDocument()
    })
  })

  it('reports the empty project variables added for the requests\' {{placeholders}}', async () => {
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, placeholderVariableCount: 6, placeholderVariableTarget: 'environments' })
    await runToCompletion()
    expect(screen.getByText('Variables to fill in')).toBeInTheDocument()
    expect(screen.getByText('6')).toBeInTheDocument()
    expect(screen.getByText(/fill them in on the Variables panel's Project tab/i)).toBeInTheDocument()
  })

  it('says where the empty variables went when the project has no environment', async () => {
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, placeholderVariableCount: 2, placeholderVariableTarget: 'project' })
    await runToCompletion()
    expect(screen.getByText(/The project has no environment/i)).toBeInTheDocument()
    expect(screen.queryByText(/added to every environment/i)).not.toBeInTheDocument()
  })

  it('names the variables that could not be added, and still completes', async () => {
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, placeholderFailedNames: ['café', 'ß'] })
    await runToCompletion()
    expect(screen.getByText(/couldn't be added — add them on the Variables panel's Project tab: café, ß\./i)).toBeInTheDocument()
  })

  it('names the variables to check when existing ones could not be read', async () => {
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, placeholderUncheckedNames: ['tenant', 'token'] })
    await runToCompletion()
    expect(screen.getByText(/Couldn't check which variables already exist/i)).toHaveTextContent('tenant, token.')
    expect(screen.queryByText(/couldn't be added/i)).not.toBeInTheDocument()
  })

  it('says the collection\'s variables went to every environment, and where to find them', async () => {
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, variableCount: 3, collectionVariableTarget: 'environments' })
    await runToCompletion()
    expect(screen.getByText(/The collection's variables were added to every environment with their values/i))
      .toHaveTextContent("find them on the Variables panel's Project tab.")
  })

  it('says where the collection\'s variables went when the project has no environment', async () => {
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, collectionVariableTarget: 'project' })
    await runToCompletion()
    expect(screen.getByText(/so the collection's variables were saved on the project/i)).toBeInTheDocument()
    expect(screen.queryByText(/added to every environment/i)).not.toBeInTheDocument()
  })

  it('names the collection variables that could not be saved everywhere, and still completes', async () => {
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, collectionVariableFailedNames: ['token', 'tenant'] })
    await runToCompletion()
    expect(screen.getByText(/These collection variables couldn't be saved in every environment/i)).toHaveTextContent('token, tenant.')
  })

  it('says nothing about empty variables when none were added', async () => {
    await runToCompletion()
    expect(screen.queryByText('Variables to fill in')).not.toBeInTheDocument()
    expect(screen.queryByText(/fill them in/i)).not.toBeInTheDocument()
  })

  it('hides the "Open first endpoint" button when the import created no endpoints', async () => {
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, endpointCount: 0, firstEndpointId: null })
    await runToCompletion()
    expect(screen.queryByRole('button', { name: 'Open first endpoint' })).not.toBeInTheDocument()
  })
})

// ── 5. Error state ────────────────────────────────────────────────────────────

describe('error state', () => {
  async function runToError(message = 'Network error') {
    vi.mocked(executeImport).mockRejectedValue(new Error(message))
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled()
    })
    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))
    await waitFor(() => {
      expect(screen.getByText('Import failed')).toBeInTheDocument()
    })
  }

  it('shows "Import failed" heading', async () => {
    await runToError()
    expect(screen.getByText('Import failed')).toBeInTheDocument()
  })

  it('displays the error message', async () => {
    await runToError('Server rejected the request')
    expect(screen.getByText('Server rejected the request')).toBeInTheDocument()
  })

  it('announces the failure as an alert', async () => {
    await runToError('Server rejected the request')
    expect(screen.getByRole('alert')).toHaveTextContent('Import failedServer rejected the request')
  })

  it('shows a Retry button', async () => {
    await runToError()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it('clicking Retry returns to preview state', async () => {
    const user = userEvent.setup()
    await runToError()
    // Reset so the retry Import works
    vi.mocked(executeImport).mockResolvedValue(MOCK_RESULT)
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: IMPORT_BUTTON })).toBeInTheDocument()
    })
  })

  it('does not auto-select a project when import fails', async () => {
    await runToError()
    expect(useUIStore.getState().selectedProjectId).toBeNull()
  })
})
