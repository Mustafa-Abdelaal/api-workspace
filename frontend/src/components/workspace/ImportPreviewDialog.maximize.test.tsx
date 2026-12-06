import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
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

import { buildImportPlan, executeImport } from '@/lib/importPostman'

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

beforeEach(() => {
  resetUIStore()
  useAuthStore.setState({ token: 'test-token', user: mockUser })
  vi.resetAllMocks()
  vi.mocked(buildImportPlan).mockReturnValue(BASE_PLAN)
  server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: mockProjects })))
})

describe('import preview maximize', () => {
  it('gives the tree wrapper the maximized min-height class and toggles data-maximized', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({ ...BASE_PLAN, endpoints: [planEndpoint('e1', 'a'), planEndpoint('e2', 'b')] })
    renderWithProviders(
      <ImportPreviewDialog open onOpenChange={vi.fn()} initialFiles={[file('c.json', COLLECTION)]} />,
    )

    const label = await screen.findByText('Select content to import')
    const wrapper = label.parentElement as HTMLElement
    expect(wrapper.className).toContain('group-data-[maximized]/dialog:min-h-[60vh]')

    const dialog = screen.getByRole('dialog')
    expect(dialog).not.toHaveAttribute('data-maximized')

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /^maximize$/i }))
    expect(dialog).toHaveAttribute('data-maximized')
  })

  it('puts the tree and the report in a right-hand column when maximized, and the settings in a left-hand one', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({ ...BASE_PLAN, endpoints: [planEndpoint('e1', 'a'), planEndpoint('e2', 'b')] })
    renderWithProviders(
      <ImportPreviewDialog open onOpenChange={vi.fn()} initialFiles={[file('c.json', COLLECTION)]} />,
    )

    const label = await screen.findByText('Select content to import')
    const right = label.parentElement!.parentElement as HTMLElement
    expect(right.className).toContain('group-data-[maximized]/dialog:col-start-2')

    const grid = right.parentElement as HTMLElement
    expect(grid.className).toContain('group-data-[maximized]/dialog:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]')

    const left = screen.getByLabelText('Destination').closest('[class*="col-start-1"]') as HTMLElement
    expect(left.parentElement).toBe(grid)
  })

  it('lets the progress log fill the dialog height instead of a fixed height', async () => {
    vi.mocked(buildImportPlan).mockReturnValue({ ...BASE_PLAN, endpoints: [planEndpoint('e1', 'a')] })
    vi.mocked(executeImport).mockReturnValue(new Promise(() => {}))
    renderWithProviders(
      <ImportPreviewDialog open onOpenChange={vi.fn()} initialFiles={[file('c.json', COLLECTION)]} />,
    )

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /^Import( \d+ requests?)?$/ }))

    const log = await screen.findByRole('log', { name: 'Import progress' })
    expect(log.classList).toContain('grow')
    expect(log.classList).toContain('basis-48')
    expect(log.classList).toContain('min-h-48')
    expect(log.classList).not.toContain('flex-1')
    expect(log.classList).not.toContain('flex-auto')
    expect(log.classList).not.toContain('h-48')
    expect(log.parentElement!.className).toContain('flex-auto')
  })
})