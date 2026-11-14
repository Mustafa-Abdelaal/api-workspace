import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore } from '@/lib/store'
import { mockProjects, mockUser } from '@/test/handlers'
import { ImportPreviewDialog } from './ImportPreviewDialog'
import type { ImportPlan, ImportPlanEndpoint } from '@/lib/importPostman'

const API = 'http://localhost:8000/api'

vi.mock('@/lib/importPostman', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/importPostman')>()
  return { ...actual, buildImportPlan: vi.fn(), executeImport: vi.fn() }
})

import { buildImportPlan } from '@/lib/importPostman'

const COLLECTION = JSON.stringify({
  info: { name: 'Pet Store', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
  item: [],
})

const BASE_PLAN: ImportPlan = {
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

function planEndpoint(id: string, name: string): ImportPlanEndpoint {
  return { _id: id, name, method: 'GET', path: `/${name}`, authType: 'inherit', authConfig: null, inheritsCollectionAuth: false, description: null, queryParams: null, folderId: null, dtoFields: [], resourceFields: [], examples: [], headers: null, pathParams: null, body: null, bodyMode: null, postmanItemId: id, matchPath: `/${name}`, fieldNotes: {} }
}

function file(name: string, content: string): File {
  return new File([content], name, { type: 'application/json' })
}

function renderDialog(files: File[], onChooseAnother?: () => void) {
  return renderWithProviders(
    <ImportPreviewDialog open onOpenChange={vi.fn()} initialFiles={files} onChooseAnother={onChooseAnother} />,
  )
}

beforeEach(() => {
  resetUIStore()
  useAuthStore.setState({ token: 'test-token', user: mockUser })
  vi.resetAllMocks()
  vi.mocked(buildImportPlan).mockReturnValue(BASE_PLAN)
  server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: mockProjects })))
})

describe('import feedback', () => {
  it('names the file and the line and column when a file is not valid JSON', async () => {
    renderDialog([file('broken.json', '{\n  "a": 1,\n  oops\n}')])

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/broken\.json isn't valid JSON \(line 3, column \d+\)/)
    expect(alert).not.toHaveTextContent(/Unexpected token/i)
  })

  it('names the unrecognised file and both Postman versions', async () => {
    renderDialog([file('other.json', JSON.stringify({ foo: 'bar' }))])

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/other\.json isn't a Postman Collection v2\.0 or v2\.1/)
  })

  it('offers Choose another file when a callback is given, and calls it', async () => {
    const user = userEvent.setup()
    const onChooseAnother = vi.fn()
    renderDialog([file('other.json', JSON.stringify({ foo: 'bar' }))], onChooseAnother)

    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: 'Choose another file' }))
    expect(onChooseAnother).toHaveBeenCalledTimes(1)
  })

  // Guard of existing behaviour (passes without the change): the new button appears only in the error state.
  it('has no Choose another file button without a parse error', async () => {
    renderDialog([file('c.json', COLLECTION)], vi.fn())

    await screen.findByRole('button', { name: 'Import' })
    expect(screen.queryByRole('button', { name: 'Choose another file' })).not.toBeInTheDocument()
  })

  it('counts the requests on the Import button', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({ ...BASE_PLAN, endpoints: [planEndpoint('e1', 'a'), planEndpoint('e2', 'b')] })
    renderDialog([file('c.json', COLLECTION)])

    expect(await screen.findByRole('button', { name: 'Import 2 requests' })).toBeInTheDocument()
  })

  it('says "1 request" for a single request', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({ ...BASE_PLAN, endpoints: [planEndpoint('e1', 'a')] })
    renderDialog([file('c.json', COLLECTION)])

    await waitFor(() => expect(screen.getByRole('button', { name: 'Import 1 request' })).toBeInTheDocument())
  })

  // Guard of existing behaviour (passes without the change): an environment-only file is accepted and keeps the plain label.
  it('keeps plain Import for an environment-only file', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({
      ...BASE_PLAN,
      collectionName: null,
      environments: [{ name: 'Staging', variables: [{ key: 'host', value: 'x' }] }],
    })
    renderDialog([file('env.json', JSON.stringify({ values: [{ key: 'host', value: 'x', enabled: true }] }))])

    expect(await screen.findByRole('button', { name: 'Import' })).toBeInTheDocument()
  })
})
