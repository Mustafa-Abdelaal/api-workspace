import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockProjects, mockUser, mockCreatedProjectId } from '@/test/handlers'
import { ImportPreviewDialog } from './ImportPreviewDialog'
import type { ImportPlan, ImportResult } from '@/lib/importPostman'

const API = 'http://localhost:8000/api'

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

import { buildImportPlan, executeImport } from '@/lib/importPostman'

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
  folders: [],
  endpoints: [],
  collectionVariables: [],
  environmentName: null,
  environmentVariables: [],
  baseUrl: null,
  collectionAuth: null,
  baseUrlVariableKey: null,
  authWarnings: [],
  flattenedFolderCount: 0,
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
        { _id: 'e1', name: 'Login', method: 'POST', path: '/login', authType: 'none', authConfig: null, inheritsCollectionAuth: false, description: null, queryParams: null, folderId: 'f1', dtoFields: [], resourceFields: [], examples: [], headers: null, pathParams: null, body: null, bodyMode: null },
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

  it('shows an auth-downgrade warning banner when the plan has authWarnings', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({
      ...MOCK_PLAN,
      authWarnings: [
        { endpointName: 'Get Users', originalAuthType: 'basic' },
        { endpointName: 'Get Orders', originalAuthType: 'apikey' },
      ],
    })

    renderDialog()

    await waitFor(() => {
      expect(screen.getByText(/2 requests used Basic and API-Key auth, imported as Inherit from Project/)).toBeInTheDocument()
    })
  })

  it('uses an Oxford-comma list for three or more distinct auth types', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({
      ...MOCK_PLAN,
      authWarnings: [
        { endpointName: 'A', originalAuthType: 'basic' },
        { endpointName: 'B', originalAuthType: 'apikey' },
        { endpointName: 'C', originalAuthType: 'digest' },
      ],
    })

    renderDialog()

    await waitFor(() => {
      expect(screen.getByText(/3 requests used Basic, API-Key, and Digest auth, imported as Inherit from Project/)).toBeInTheDocument()
    })
  })

  it('uses singular grammar for a single auth-downgrade warning', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({
      ...MOCK_PLAN,
      authWarnings: [{ endpointName: 'Get Users', originalAuthType: 'basic' }],
    })

    renderDialog()

    await waitFor(() => {
      expect(screen.getByText(/1 request used Basic auth, imported as Inherit from Project/)).toBeInTheDocument()
    })
  })

  it('shows no auth-downgrade warning banner when the plan has no authWarnings', async () => {
    renderDialog()

    await waitFor(() => {
      expect(screen.getByLabelText('Project name')).toBeInTheDocument()
    })
    expect(screen.queryByText(/imported as Inherit from Project/)).not.toBeInTheDocument()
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

    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
  })

  it('Import button is enabled when project name is filled', async () => {
    renderDialog()

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled()
    })
  })

  it('does not render when open=false', () => {
    renderDialog(false, null)
    expect(screen.queryByText('Import Postman Collection')).not.toBeInTheDocument()
  })

  it('imports without creating resources by default (checkbox unchecked)', async () => {
    const user = userEvent.setup()
    renderDialog()

    await waitFor(() => expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled())
    expect(screen.getByRole('checkbox', { name: /create resources from example responses/i })).not.toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Import' }))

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

    await waitFor(() => expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled())
    await user.click(screen.getByRole('checkbox', { name: /create resources from example responses/i }))
    await user.click(screen.getByRole('button', { name: 'Import' }))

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
    await waitFor(() => expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled())
    expect(screen.queryByRole('checkbox', { name: /ignore duplicate endpoints/i })).not.toBeInTheDocument()
  })

  it('is offered, unchecked, once importing into an existing project', async () => {
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled())
    await chooseExistingProject(user)

    expect(screen.getByRole('checkbox', { name: /ignore duplicate endpoints/i })).not.toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Import' }))
    await waitFor(() =>
      expect(executeImport).toHaveBeenCalledWith(
        MOCK_PLAN,
        { mode: 'existing', projectId: mockProjects[0].id },
        expect.anything(),
        { createResources: false, skipDuplicateEndpoints: false },
      ),
    )
  })

  it('passes the option through when checked and reports the skipped count', async () => {
    vi.mocked(executeImport).mockResolvedValue({ ...MOCK_RESULT, skippedEndpointCount: 7 })
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled())
    await chooseExistingProject(user)

    await user.click(screen.getByText('Ignore duplicate endpoints'))
    expect(screen.getByRole('checkbox', { name: /ignore duplicate endpoints/i })).toBeChecked()
    expect(screen.getByText(/duplicates are left as they are/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Import' }))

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
  })

  it('does not apply the option after switching back to a new project', async () => {
    const user = userEvent.setup()
    renderDialog()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled())
    await chooseExistingProject(user)
    await user.click(screen.getByText('Ignore duplicate endpoints'))

    await user.click(screen.getByRole('combobox', { name: 'Destination' }))
    await user.click(await screen.findByRole('option', { name: 'Create new project' }))
    expect(screen.queryByRole('checkbox', { name: /ignore duplicate endpoints/i })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Import' }))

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

  it('shows error when no collection file is detected (environment-only input)', async () => {
    // Passing an environment file with no collection: detectFileType → 'environment',
    // so collectionJson stays null and the component sets the error message directly.
    renderDialog(true, makeFileList('env.json', ENV_ONLY_CONTENT))

    await waitFor(() => {
      expect(screen.getByText(/No Postman Collection v2\.1 or OpenAPI 3\.x file found/i)).toBeInTheDocument()
    })
    // The refusal is announced, not only shown.
    expect(screen.getByRole('alert')).toHaveTextContent(/No Postman Collection v2\.1 or OpenAPI 3\.x file found/i)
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
      expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled()
    })
    await user.click(screen.getByRole('button', { name: 'Import' }))

    await waitFor(() => {
      expect(screen.getByLabelText('Import progress')).toBeInTheDocument()
    })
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
      expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled()
    })
    await user.click(screen.getByRole('button', { name: 'Import' }))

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
      expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled()
    })
    await user.click(screen.getByRole('button', { name: 'Import' }))
    await waitFor(() => {
      expect(screen.getByText('Import complete')).toBeInTheDocument()
    })
  }

  it('shows "Import complete" heading', async () => {
    await runToCompletion()
    expect(screen.getByText('Import complete')).toBeInTheDocument()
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
      expect(screen.getByRole('button', { name: 'Import' })).not.toBeDisabled()
    })
    await user.click(screen.getByRole('button', { name: 'Import' }))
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
      expect(screen.getByRole('button', { name: 'Import' })).toBeInTheDocument()
    })
  })

  it('does not auto-select a project when import fails', async () => {
    await runToError()
    expect(useUIStore.getState().selectedProjectId).toBeNull()
  })
})
