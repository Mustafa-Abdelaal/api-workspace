import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockProjects, mockUser } from '@/test/handlers'
import { ImportPreviewDialog } from './ImportPreviewDialog'
import type { ImportPlan, ImportResult } from '@/lib/importPostman'
import { projectsQueryKey } from '@/features/projects/queries/useProjectList'
import type { Project } from '@/types/project'

const API = 'http://localhost:8000/api'

// The Import button carries the request count ("Import 3 requests") for a collection with requests.
const IMPORT_BUTTON = /^Import( \d+ requests?)?$/

// ── Mock importPostman module ─────────────────────────────────────────────────

vi.mock('@/lib/importPostman', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/importPostman')>()
  return {
    ...actual,
    buildImportPlan: vi.fn(),
    executeImport: vi.fn(),
  }
})

import { buildImportPlan, executeImport } from '@/lib/importPostman'

vi.mock('@/lib/enrichPostman', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/enrichPostman')>()
  return { ...actual, executeEnrich: vi.fn() }
})

// ── Fixtures ──────────────────────────────────────────────────────────────────

const VALID_COLLECTION_CONTENT = JSON.stringify({
  info: { name: 'Pet Store', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
  item: [],
})

// A project the viewer may not edit — added to the list here, never to mockProjects in handlers.ts.
const readOnlyProject: Project = {
  id: '01JRTEST000000PROJ0000003',
  name: 'Read Only API',
  description: null,
  base_url: null,
  default_auth_type: 'none',
  default_auth_config: null,
  is_verified: false,
  my_role: 'qa',
  my_can_edit: false,
  is_official: false,
  owner_name: 'Test User',
  member_count: 2,
  created_at: '2026-01-03T00:00:00.000000Z',
  updated_at: '2026-01-03T00:00:00.000000Z',
}

const PROJECTS: Project[] = [...mockProjects, readOnlyProject]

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

const ENV_PLAN: ImportPlan = {
  ...MOCK_PLAN,
  collectionName: null,
  environments: [
    { name: 'Staging', variables: [{ key: 'host', value: 'x' }] },
    { name: 'Production', variables: [{ key: 'host', value: 'y' }, { key: 'token', value: 't' }] },
  ],
}

const MOCK_RESULT: ImportResult = {
  projectId: mockProjects[0].id,
  folderCount: 0,
  endpointCount: 0,
  dtoCount: 0,
  resourceCount: 0,
  exampleCount: 0,
  variableCount: 0,
  collectionVariableTarget: null,
  collectionVariableFailedNames: [],
  firstEndpointId: null,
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

function makeFileList(name = 'collection.json', content = VALID_COLLECTION_CONTENT): File[] {
  return [new File([content], name, { type: 'application/json' })]
}

// Renders like the original file's renderDialog, but with the project list
// pre-populated in the query cache so the dialog's preselect reads it synchronously.
function renderDialog(open = true, files: File[] | null = makeFileList()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  queryClient.setQueryData(projectsQueryKey, PROJECTS)
  const onOpenChange = vi.fn()
  return {
    ...render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ImportPreviewDialog open={open} onOpenChange={onOpenChange} initialFiles={files} />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
    onOpenChange,
    queryClient,
  }
}

async function chooseExistingProject(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('combobox', { name: 'Destination' }))
  await user.click(await screen.findByRole('option', { name: 'Add to existing project' }))
  await user.click(screen.getByRole('combobox', { name: 'Existing project' }))
  await user.click(await screen.findByRole('option', { name: mockProjects[0].name }))
}

// ── Setup ──────────────────────────────────────────────────────────────────────

beforeEach(() => {
  resetUIStore()
  useAuthStore.setState({ token: 'test-token', user: mockUser })
  vi.resetAllMocks()
  vi.mocked(buildImportPlan).mockReturnValue(MOCK_PLAN)
  vi.mocked(executeImport).mockResolvedValue(MOCK_RESULT)
  server.use(
    http.get(`${API}/projects`, ({ request }) => {
      const auth = request.headers.get('Authorization')
      if (!auth?.startsWith('Bearer ')) {
        return HttpResponse.json({ message: 'Unauthenticated.' }, { status: 401 })
      }
      return HttpResponse.json({ data: PROJECTS })
    }),
  )
})

// ── Existing-project destination ──────────────────────────────────────────────

describe('Add to existing project', () => {
  it('lists only editable projects in the Existing project select', async () => {
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)
    // Re-open the select to inspect what it lists.
    await user.click(screen.getByRole('combobox', { name: 'Existing project' }))

    await waitFor(() => expect(screen.getByRole('option', { name: 'Alpha API' })).toBeInTheDocument())
    expect(screen.getByRole('option', { name: 'Beta Service' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Read Only API' })).not.toBeInTheDocument()
  })

  it('sends skipDuplicateEndpoints false once the ticked box is unticked', async () => {
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled())
    await chooseExistingProject(user)
    expect(screen.getByRole('checkbox', { name: /ignore duplicate endpoints/i })).toBeChecked()
    await user.click(screen.getByRole('checkbox', { name: /ignore duplicate endpoints/i }))

    await user.click(screen.getByRole('button', { name: IMPORT_BUTTON }))
    await waitFor(() =>
      expect(executeImport).toHaveBeenCalledWith(
        expect.anything(),
        { mode: 'existing', projectId: mockProjects[0].id },
        expect.anything(),
        { createResources: false, skipDuplicateEndpoints: false },
      ),
    )
  })

  it('does not preselect a read-only sidebar project and keeps Import disabled until one is chosen', async () => {
    useUIStore.setState({ selectedProjectId: readOnlyProject.id })
    const user = userEvent.setup()
    vi.mocked(buildImportPlan).mockReturnValue(ENV_PLAN)
    renderDialog(true, makeFileList('env.json', JSON.stringify({ values: [{ key: 'host', value: 'x', enabled: true }] })))

    await waitFor(() => expect(screen.getByText('Import Postman Environments')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: IMPORT_BUTTON })).toBeDisabled()

    await user.click(screen.getByRole('combobox', { name: 'Existing project' }))
    await user.click(await screen.findByRole('option', { name: 'Alpha API' }))
    expect(screen.getByRole('button', { name: IMPORT_BUTTON })).not.toBeDisabled()
  })
})
