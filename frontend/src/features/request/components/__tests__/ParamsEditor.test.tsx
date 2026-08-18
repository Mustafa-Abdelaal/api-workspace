import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser, mockProjects } from '@/test/handlers'
import { ParamsEditor } from '../ParamsEditor'
import type { Endpoint } from '@/types/endpoint'

const projectId = mockProjects[0].id
const tabId = 'test-tab-params'

const baseEndpoint: Endpoint = {
  id: '01JRTEST000000ENDP0000001',
  project_id: projectId,
  folder_id: null,
  resource_id: null,
  request_schema_id: null,
  order: 0,
  method: 'GET',
  path: '/users',
  name: null,
  description: null,
  auth_type: 'none',
  auth_config: null,
  query_params: null,
  headers: null,
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
}

const endpointWithParams: Endpoint = {
  ...baseEndpoint,
  query_params: [
    { key: 'limit', value: '10', enabled: true },
    { key: 'sort', value: 'asc', enabled: false },
  ],
}

function seedDraft(url = '/users') {
  useUIStore.setState({
    requestDrafts: {
      [tabId]: { method: 'GET', url, headers: [], body: '' },
    },
  })
}

describe('ParamsEditor', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    seedDraft()
  })

  it('renders with rows initialised from endpoint.query_params', () => {
    renderWithProviders(
      <ParamsEditor endpoint={endpointWithParams} projectId={projectId} tabId={tabId} />,
    )
    expect(screen.getByDisplayValue('limit')).toBeInTheDocument()
    expect(screen.getByDisplayValue('sort')).toBeInTheDocument()
  })

  it('shows the active param count hint for enabled rows with a key', () => {
    renderWithProviders(
      <ParamsEditor endpoint={endpointWithParams} projectId={projectId} tabId={tabId} />,
    )
    // only the enabled row counts
    expect(screen.getByText('1 active param will be appended to the URL when sending')).toBeInTheDocument()
  })

  it('calls onCountChange with the active count on mount', () => {
    const onCountChange = vi.fn()
    renderWithProviders(
      <ParamsEditor endpoint={endpointWithParams} projectId={projectId} tabId={tabId} onCountChange={onCountChange} />,
    )
    expect(onCountChange).toHaveBeenCalledWith(1)
  })

  it('adds an empty row when "Add Parameter" is clicked', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <ParamsEditor endpoint={baseEndpoint} projectId={projectId} tabId={tabId} />,
    )
    await user.click(screen.getByText('Add Parameter'))
    expect(screen.getAllByLabelText('Parameter key')).toHaveLength(1)
  })

  it('removes a row when its remove button is clicked', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <ParamsEditor endpoint={endpointWithParams} projectId={projectId} tabId={tabId} />,
    )
    const removeButtons = screen.getAllByLabelText('Remove parameter')
    await user.click(removeButtons[0])
    expect(screen.queryByDisplayValue('limit')).not.toBeInTheDocument()
  })

  it('populates rows from ?key=val typed in the URL bar', async () => {
    renderWithProviders(
      <ParamsEditor endpoint={baseEndpoint} projectId={projectId} tabId={tabId} />,
    )
    // Simulate user typing a query string directly in the URL bar
    act(() => {
      useUIStore.setState({
        requestDrafts: {
          [tabId]: { method: 'GET', url: '/users?page=2&q=hello', headers: [], body: '' },
        },
      })
    })
    expect(await screen.findByDisplayValue('page')).toBeInTheDocument()
    expect(screen.getByDisplayValue('2')).toBeInTheDocument()
  })

  it('syncs rows into the URL bar draft when a row key is changed', async () => {
    const user = userEvent.setup()
    seedDraft('/users?limit=10')
    renderWithProviders(
      <ParamsEditor
        endpoint={{ ...baseEndpoint, query_params: [{ key: 'limit', value: '10', enabled: true }] }}
        projectId={projectId}
        tabId={tabId}
      />,
    )
    const keyInput = screen.getByDisplayValue('limit')
    await user.clear(keyInput)
    await user.type(keyInput, 'per_page')
    const draft = useUIStore.getState().requestDrafts[tabId]
    expect(draft?.url).toContain('per_page=10')
  })
})
