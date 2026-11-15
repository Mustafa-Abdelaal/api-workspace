import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { executeImport } from '@/lib/importPostman'
import type { ImportPlan, ImportResult } from '@/lib/importPostman'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { folderListQueryKey } from '@/features/folders/queries/useFolderMutations'
import { EnrichLeftOutStep } from './EnrichLeftOutStep'
import type { LeftOutRequest } from '@/lib/enrichPostman'

vi.mock('@/lib/importPostman', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/importPostman')>()
  return { ...actual, executeImport: vi.fn() }
})

const PROJECT_ID = 'p1'

const PLAN: ImportPlan = {
  collectionName: 'Tests',
  collectionDescription: null,
  folders: [],
  endpoints: [
    { _id: 'p1', name: 'Login', method: 'POST', path: '/login', authType: 'inherit', authConfig: null, inheritsCollectionAuth: false, description: null, queryParams: null, folderId: null, dtoFields: [], resourceFields: [], examples: [], headers: null, pathParams: null, body: null, bodyMode: null, postmanItemId: 'p1', matchPath: '/login', fieldNotes: {} },
    { _id: 'p2', name: 'Orphan', method: 'GET', path: '/orphan', authType: 'inherit', authConfig: null, inheritsCollectionAuth: false, description: null, queryParams: null, folderId: null, dtoFields: [], resourceFields: [], examples: [], headers: null, pathParams: null, body: null, bodyMode: null, postmanItemId: 'p2', matchPath: '/orphan', fieldNotes: {} },
    { _id: 'p3', name: 'Skipped', method: 'GET', path: '/skipped', authType: 'inherit', authConfig: null, inheritsCollectionAuth: false, description: null, queryParams: null, folderId: null, dtoFields: [], resourceFields: [], examples: [], headers: null, pathParams: null, body: null, bodyMode: null, postmanItemId: 'p3', matchPath: '/skipped', fieldNotes: {} },
  ],
  collectionVariables: [{ key: 'url', value: 'https://pms.test' }],
  environments: [],
  globalVariables: [],
  baseUrl: null,
  collectionAuth: null,
  baseUrlVariableKey: null,
  hostVariable: 'apiHost',
  changes: [],
  flattenedFolderCount: 0,
}

const LEFTOUT: LeftOutRequest[] = [
  { name: 'Login', method: 'POST', path: '/login', reason: 'No match', planId: 'p1' },
  { name: 'Orphan', method: 'GET', path: '/orphan', reason: 'Pick a match: none chosen', planId: 'p2' },
  { name: 'Skipped', method: 'GET', path: '/skipped', reason: 'Unticked', planId: 'p3' },
]

function renderStep(leftOut: LeftOutRequest[] = LEFTOUT, plan: ImportPlan = PLAN) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return {
    ...render(
      <QueryClientProvider client={queryClient}>
        <EnrichLeftOutStep plan={plan} leftOut={leftOut} projectId={PROJECT_ID} />
      </QueryClientProvider>,
    ),
    queryClient,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(executeImport).mockResolvedValue({} as ImportResult)
})

describe('EnrichLeftOutStep', () => {
  it('offers only requests with no twin', async () => {
    const user = userEvent.setup()
    renderStep()
    await waitFor(() => expect(screen.getByRole('button', { name: /Add 2 as endpoints/ })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /Add 2 as endpoints/ }))
    await waitFor(() => expect(executeImport).toHaveBeenCalledTimes(1))

    const [planArg, destination, , options] = vi.mocked(executeImport).mock.calls[0]
    expect(planArg.endpoints.map((e) => e._id).sort()).toEqual(['p1', 'p2'])
    expect(planArg.collectionVariables).toEqual([])
    expect(planArg.hostVariable).toBeNull()
    expect(planArg.baseUrl).toBeNull()
    expect(destination).toEqual({ mode: 'existing', projectId: PROJECT_ID })
    expect(options).toEqual({ createResources: false, skipDuplicateEndpoints: true })
  })

  it('shows Added after success and refreshes the lists', async () => {
    const user = userEvent.setup()
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    vi.mocked(executeImport).mockResolvedValue({ endpointCount: 1, skippedEndpointCount: 1 } as ImportResult)
    render(
      <QueryClientProvider client={queryClient}>
        <EnrichLeftOutStep plan={PLAN} leftOut={LEFTOUT.slice(0, 2)} projectId={PROJECT_ID} />
      </QueryClientProvider>,
    )
    await user.click(screen.getByRole('button', { name: /Add 2 as endpoints/ }))
    await waitFor(() => expect(screen.getByText('Added 1')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /Add 2 as endpoints/ })).not.toBeInTheDocument()
    expect(screen.getByText('1 already there')).toBeInTheDocument()
    expect(invalidate).toHaveBeenCalledWith({ queryKey: endpointListQueryKey(PROJECT_ID) })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: folderListQueryKey(PROJECT_ID) })
  })

  it('hides the button when every request was already there', async () => {
    const user = userEvent.setup()
    vi.mocked(executeImport).mockResolvedValue({ endpointCount: 0, skippedEndpointCount: 2 } as ImportResult)
    renderStep()
    await user.click(screen.getByRole('button', { name: /Add 2 as endpoints/ }))
    await waitFor(() => expect(screen.getByText('2 already there')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /Add 2 as endpoints/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/^Added/)).not.toBeInTheDocument()
  })

  it('shows the error and keeps the button', async () => {
    const user = userEvent.setup()
    vi.mocked(executeImport).mockRejectedValue(new Error('boom'))
    renderStep()
    await user.click(screen.getByRole('button', { name: /Add 2 as endpoints/ }))
    await waitFor(() => expect(screen.getByText('boom')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /Add 2 as endpoints/ })).toBeInTheDocument()
  })

  it('renders nothing when only unticked requests were left out', () => {
    const { container } = renderStep([LEFTOUT[2]])
    expect(container.firstChild).toBeNull()
  })
})
