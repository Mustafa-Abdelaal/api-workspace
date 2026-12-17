import { StrictMode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, act, within, fireEvent } from '@testing-library/react'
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
  response_shape: 'single',
  response_wrapped: true,
  order: 0,
  method: 'GET',
  path: '/users',
  name: null,
  description: null,
  auth_type: 'none',
  auth_config: null,
  query_params: null,
  headers: null,
  body: null,
  body_mode: null,
  path_params: null,
  is_local: false,
  source: null,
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

  it('shows a Path Params row for each :name segment in the URL, with its stored value', () => {
    seedDraft('/cart/:cart/items/:item')
    useUIStore.setState({ pathParamDrafts: { [tabId]: { cart: '42' } } })
    renderWithProviders(<ParamsEditor endpoint={baseEndpoint} projectId={projectId} tabId={tabId} />)

    expect(screen.getByText('Path Params')).toBeInTheDocument()
    expect(screen.getByLabelText('Path param cart value')).toHaveValue('42')
    expect(screen.getByLabelText('Path param item value')).toHaveValue('')
  })

  it('hides the Path Params section when the URL has no :name segments', () => {
    renderWithProviders(<ParamsEditor endpoint={baseEndpoint} projectId={projectId} tabId={tabId} />)

    expect(screen.queryByText('Path Params')).not.toBeInTheDocument()
  })

  it('adds a Path Params row when a :name segment is typed into the URL bar', async () => {
    renderWithProviders(<ParamsEditor endpoint={baseEndpoint} projectId={projectId} tabId={tabId} />)

    act(() => {
      useUIStore.setState({
        requestDrafts: { [tabId]: { method: 'GET', url: '/users/:id', headers: [], body: '' } },
      })
    })

    expect(await screen.findByLabelText('Path param id value')).toBeInTheDocument()
  })

  it('stores an edited path param value', () => {
    seedDraft('/cart/:cart')
    renderWithProviders(<ParamsEditor endpoint={baseEndpoint} projectId={projectId} tabId={tabId} />)

    fireEvent.change(screen.getByLabelText('Path param cart value'), { target: { value: '{{cartId}}' } })

    expect(useUIStore.getState().pathParamDrafts[tabId]).toEqual({ cart: '{{cartId}}' })
  })

  it('counts path params toward onCountChange', () => {
    seedDraft('/cart/:cart/items/:item')
    const onCountChange = vi.fn()
    renderWithProviders(
      <ParamsEditor endpoint={baseEndpoint} projectId={projectId} tabId={tabId} onCountChange={onCountChange} />,
    )

    expect(onCountChange).toHaveBeenLastCalledWith(2)
  })

  it('does not mark the endpoint tab unsaved just by opening Params under React StrictMode', () => {
    renderWithProviders(
      <StrictMode>
        <ParamsEditor endpoint={baseEndpoint} projectId={projectId} tabId={tabId} />
      </StrictMode>,
    )

    expect(useUIStore.getState().saveStatus[tabId]).toBeUndefined()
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

  it('clears rows when the URL bar query string is removed', async () => {
    renderWithProviders(
      <ParamsEditor endpoint={baseEndpoint} projectId={projectId} tabId={tabId} />,
    )
    // Simulate the user typing a query string directly into the URL bar
    act(() => {
      useUIStore.setState({
        requestDrafts: {
          [tabId]: { method: 'GET', url: '/users?page=2&q=hello', headers: [], body: '' },
        },
      })
    })
    expect(await screen.findByDisplayValue('page')).toBeInTheDocument()
    // Simulate the URL bar being replaced with a URL that has no query string
    act(() => {
      useUIStore.setState({
        requestDrafts: {
          [tabId]: { method: 'GET', url: 'https://api.example.com/other', headers: [], body: '' },
        },
      })
    })
    expect(screen.queryByDisplayValue('page')).not.toBeInTheDocument()
    expect(screen.queryByText(/active param.*will be appended/)).not.toBeInTheDocument()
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

  // ── Bulk edit ──────────────────────────────────────────────────────────────

  it('defaults to Table mode and hides the bulk textarea', () => {
    renderWithProviders(
      <ParamsEditor endpoint={baseEndpoint} projectId={projectId} tabId={tabId} />,
    )
    const tablist = within(screen.getByRole('tablist', { name: 'Parameter input mode' }))
    expect(tablist.getByRole('tab', { name: 'Table' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('textbox', { name: 'Bulk edit parameters' })).not.toBeInTheDocument()
  })

  it('seeds the bulk textarea from existing rows when switching to Bulk Edit', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <ParamsEditor endpoint={endpointWithParams} projectId={projectId} tabId={tabId} />,
    )
    await user.click(within(screen.getByRole('tablist', { name: 'Parameter input mode' })).getByRole('tab', { name: 'Bulk Edit' }))
    expect(screen.getByRole('textbox', { name: 'Bulk edit parameters' })).toHaveValue('limit: 10\n// sort: asc')
  })

  it('parses bulk-edited text into rows and syncs the URL bar', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <ParamsEditor endpoint={baseEndpoint} projectId={projectId} tabId={tabId} />,
    )
    await user.click(within(screen.getByRole('tablist', { name: 'Parameter input mode' })).getByRole('tab', { name: 'Bulk Edit' }))
    await user.type(screen.getByRole('textbox', { name: 'Bulk edit parameters' }), 'status: open')

    const draft = useUIStore.getState().requestDrafts[tabId]
    expect(draft?.url).toContain('status=open')
  })

  it('switches back to Table mode showing the bulk-edited rows', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <ParamsEditor endpoint={baseEndpoint} projectId={projectId} tabId={tabId} />,
    )
    const tablist = within(screen.getByRole('tablist', { name: 'Parameter input mode' }))
    await user.click(tablist.getByRole('tab', { name: 'Bulk Edit' }))
    await user.type(screen.getByRole('textbox', { name: 'Bulk edit parameters' }), 'status: open')
    await user.click(tablist.getByRole('tab', { name: 'Table' }))

    expect(screen.getByDisplayValue('status')).toBeInTheDocument()
  })
})

describe('ParamsEditor — team notes (ADR 038 §3)', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('shows the note keyed by a query param under its row', () => {
    seedDraft('/users?page=1')
    const endpoint = { ...baseEndpoint, query_params: [{ key: 'page', value: '1', enabled: true }] }
    renderWithProviders(
      <ParamsEditor endpoint={endpoint} projectId={projectId} tabId={tabId} fieldNotes={{ 'query:page': 'Starts at 1', 'header:page': 'Not this' }} />,
    )
    expect(screen.getByText('Starts at 1')).toBeInTheDocument()
    expect(screen.queryByText('Not this')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Parameter value')).toHaveAccessibleDescription('Team note: Starts at 1')
  })
})

describe('ParamsEditor — query keys of a source-managed endpoint (F24-RUN)', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  const endpoint = { ...baseEndpoint, query_params: [{ key: 'page', value: '1', enabled: true }] }

  it('keeps the key cells editable and describes them, and the bulk editor, as not saved', async () => {
    const user = userEvent.setup()
    seedDraft('/users?page=1')
    renderWithProviders(<ParamsEditor endpoint={endpoint} projectId={projectId} tabId={tabId} sourceManaged />)

    const hint = 'Not saved: managed by sync. A query key you add, rename or remove is used by Send only. Values and on/off still save for the keys already there.'
    const key = screen.getByLabelText('Parameter key')
    expect(key).toBeEnabled()
    expect(key).toHaveAccessibleDescription(hint)
    fireEvent.change(key, { target: { value: 'offset' } })
    expect(useUIStore.getState().requestDrafts[tabId]?.url).toBe('/users?offset=1')

    await user.click(screen.getByRole('tab', { name: 'Bulk Edit' }))
    expect(screen.getByLabelText('Bulk edit parameters')).toHaveAccessibleDescription(hint)
  })

  it('shows no hint for a hand-made endpoint', () => {
    seedDraft('/users?page=1')
    renderWithProviders(<ParamsEditor endpoint={endpoint} projectId={projectId} tabId={tabId} />)
    expect(screen.queryByText(/Not saved: managed by sync/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Parameter key')).not.toHaveAttribute('aria-describedby')
  })
})

describe('ParamsEditor — what the document says about each param (UX-run-query-params-no-metadata)', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  const doc = { description: null, type: 'string', required: false, enum_values: null, enum_labels: null, example: null, default_value: null }
  const synced: Endpoint = {
    ...baseEndpoint,
    path: '/orders',
    source: { key: 'GET /orders', removed_at: null },
    query_params: [
      { key: 'status', value: '', enabled: true },
      { key: 'per_page', value: '', enabled: false },
    ],
    query_param_docs: [
      { ...doc, key: 'status', type: 'enum', required: true, description: 'Order status', enum_values: ['pending', 'paid', 'cancelled'], enum_labels: [null, 'Paid in full', null] },
      { ...doc, key: 'per_page', type: 'integer', default_value: '15' },
    ],
  }

  function statusValue() {
    return useUIStore.getState().queryParamDrafts[tabId]?.find((row) => row.key === 'status')?.value
  }

  it('shows each param’s type, required flag and description, and its default as the placeholder', () => {
    seedDraft('/orders?status=')
    renderWithProviders(<ParamsEditor endpoint={synced} projectId={projectId} tabId={tabId} />)
    expect(screen.getByText('enum')).toBeInTheDocument()
    expect(screen.getByText('integer')).toBeInTheDocument()
    expect(screen.getAllByText('required')).toHaveLength(1)
    expect(screen.getByText('Order status')).toBeInTheDocument()
    expect(screen.getAllByRole('combobox', { name: 'Parameter value' })[0]).toHaveAccessibleDescription('Order status')
    expect(screen.getByPlaceholderText('default: 15')).toBeInTheDocument()
  })

  it('shows the generated sample of a required param as a muted placeholder, never as its value', () => {
    const endpoint: Endpoint = {
      ...synced,
      query_params: [{ key: 'limit', value: '', enabled: true }],
      query_param_docs: [{ ...doc, key: 'limit', type: 'integer', required: true, sample: '15' }],
    }
    seedDraft('/orders?limit=')
    renderWithProviders(<ParamsEditor endpoint={endpoint} projectId={projectId} tabId={tabId} />)
    expect(screen.getByPlaceholderText('sample: 15')).toHaveValue('')
  })

  it('gives a documented path param its type and allowed values', async () => {
    const user = userEvent.setup()
    const endpoint: Endpoint = {
      ...synced,
      path: '/orders/:status',
      path_params: { status: '' },
      query_params: null,
      query_param_docs: null,
      path_param_docs: [{ ...doc, key: 'status', type: 'enum', required: true, enum_values: ['1', '2'], enum_labels: ['Pending', 'Paid'] }],
    }
    seedDraft('/orders/:status')
    renderWithProviders(<ParamsEditor endpoint={endpoint} projectId={projectId} tabId={tabId} />)
    expect(screen.getByText('enum')).toBeInTheDocument()
    const select = screen.getByRole('combobox', { name: 'Path param status value' })
    await user.click(select)
    await user.click(await screen.findByRole('option', { name: '1 — Pending' }))
    expect(select).toHaveTextContent('1 — Pending')
  })

  it('picks an enum param’s value from its allowed values, labelled', async () => {
    const user = userEvent.setup()
    seedDraft('/orders?status=')
    renderWithProviders(<ParamsEditor endpoint={synced} projectId={projectId} tabId={tabId} />)
    const select = screen.getAllByRole('combobox', { name: 'Parameter value' })[0]
    expect(select).toHaveTextContent('Pick a value')
    await user.click(select)
    expect(await screen.findByRole('option', { name: 'pending' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Variable or custom value…' })).toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: 'paid — Paid in full' }))
    expect(statusValue()).toBe('paid')
    expect(useUIStore.getState().requestDrafts[tabId]?.url).toBe('/orders?status=paid')
  })

  it('warns about a value off the list but still sends it, and takes a variable without a warning', () => {
    seedDraft('/orders?status=refunded')
    const endpoint = { ...synced, query_params: [{ key: 'status', value: 'refunded', enabled: true }] }
    renderWithProviders(<ParamsEditor endpoint={endpoint} projectId={projectId} tabId={tabId} />)
    const input = screen.getByDisplayValue('refunded')
    expect(screen.getByText('Not one of the allowed values (pending, paid — Paid in full, cancelled). It is sent as typed.')).toBeInTheDocument()
    expect(input).toHaveAccessibleDescription(/Not one of the allowed values/)
    expect(useUIStore.getState().requestDrafts[tabId]?.url).toBe('/orders?status=refunded')

    fireEvent.change(input, { target: { value: '{{orderStatus}}' } })
    expect(statusValue()).toBe('{{orderStatus}}')
    expect(screen.queryByText(/Not one of the allowed values/)).not.toBeInTheDocument()
  })

  it('leaves a key the document lacks, and a hand-made endpoint, as plain text rows', () => {
    seedDraft('/orders?debug=1')
    const endpoint = { ...synced, query_params: [{ key: 'debug', value: '1', enabled: true }] }
    const { unmount } = renderWithProviders(<ParamsEditor endpoint={endpoint} projectId={projectId} tabId={tabId} />)
    expect(screen.queryByText('required')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Parameter value')).toHaveValue('1')
    expect(screen.getByLabelText('Parameter value')).not.toHaveAttribute('aria-describedby')
    unmount()

    renderWithProviders(<ParamsEditor endpoint={endpointWithParams} projectId={projectId} tabId={tabId} />)
    expect(screen.getAllByPlaceholderText('value')).toHaveLength(2)
  })
})

describe('ParamsEditor — rows checked against the address when it mounts', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  it('writes nothing when the address and the stored rows match, including a value with "&" and no "="', () => {
    const rows = [
      { key: 'q', value: 'Tom & Jerry', enabled: true },
      { key: 'limit', value: '10', enabled: true },
    ]
    seedDraft('/users?q=Tom & Jerry&limit=10')
    useUIStore.setState({ queryParamDrafts: { [tabId]: rows } })

    renderWithProviders(<ParamsEditor endpoint={baseEndpoint} projectId={projectId} tabId={tabId} />)

    expect(useUIStore.getState().queryParamDrafts[tabId]).toBe(rows)
    expect(useUIStore.getState().requestDrafts[tabId].url).toBe('/users?q=Tom & Jerry&limit=10')
  })

  it('still takes the address when it was edited while Params was closed', () => {
    seedDraft('/users?limit=25')
    useUIStore.setState({ queryParamDrafts: { [tabId]: [{ key: 'limit', value: '10', enabled: true }] } })

    renderWithProviders(<ParamsEditor endpoint={baseEndpoint} projectId={projectId} tabId={tabId} />)

    expect(screen.getByDisplayValue('25')).toBeInTheDocument()
    expect(useUIStore.getState().queryParamDrafts[tabId]).toEqual([{ key: 'limit', value: '25', enabled: true }])
  })
})

describe('ParamsEditor — the Scratchpad (no endpoint)', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  it('shows the address\'s params when it mounts and keeps them when a row is edited', async () => {
    seedDraft('https://example.com/a?page=1&sort=name')
    const user = userEvent.setup()

    renderWithProviders(<ParamsEditor endpoint={null} projectId="" tabId={tabId} />)

    expect(screen.getByDisplayValue('page')).toBeInTheDocument()
    expect(screen.getByDisplayValue('sort')).toBeInTheDocument()
    await user.type(screen.getByDisplayValue('name'), 'x')
    expect(useUIStore.getState().requestDrafts[tabId].url).toBe('https://example.com/a?page=1&sort=namex')
  })
})
