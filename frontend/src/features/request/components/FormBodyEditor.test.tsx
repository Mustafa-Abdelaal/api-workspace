import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, act } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser, setMockGlobalVariables } from '@/test/handlers'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { FormBodyEditor } from './FormBodyEditor'
import type { Field } from '@/types/field'
import type { ExecutionResponse } from '@/types/execution'

const TAB_ID = 'form-body-editor-tab'

// ── Fixtures ──────────────────────────────────────────────────────────────────

const REQUIRED_STRING_FIELD: Field = {
  id: 'f-name',
  fieldable_id: 'dto-1',
  fieldable_type: 'dto',
  name: 'name',
  type: 'string',
  required: true,
  nullable: false,
  default_value: null,
  example: null,
  description: null,
  enum_values: null,
  enum_labels: null, sample_value: null, alternatives: null,
  resource_id: null,
  created_at: '',
  updated_at: '',
}

const OPTIONAL_INTEGER_FIELD: Field = {
  id: 'f-age',
  fieldable_id: 'dto-1',
  fieldable_type: 'dto',
  name: 'age',
  type: 'integer',
  required: false,
  nullable: false,
  default_value: null,
  example: null,
  description: null,
  enum_values: null,
  enum_labels: null, sample_value: null, alternatives: null,
  resource_id: null,
  created_at: '',
  updated_at: '',
}

function seedRows() {
  useUIStore.setState({
    formRows: {
      [TAB_ID]: [
        { id: 'row-1', key: 'name', value: 'Alice', enabled: true },
        { id: 'row-2', key: 'email', value: 'alice@example.com', enabled: true },
      ],
    },
  })
}

describe('FormBodyEditor', () => {
  beforeEach(() => resetUIStore())

  // ── Empty state ────────────────────────────────────────────────────────────

  it('shows column headers and Add Row button when there are no rows', () => {
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    expect(screen.getByText('Key')).toBeInTheDocument()
    expect(screen.getByText('Value')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add Row' })).toBeInTheDocument()
    expect(screen.queryAllByLabelText('Row key')).toHaveLength(0)
  })

  // ── Happy path — row rendering ─────────────────────────────────────────────

  it('renders all rows from the store', () => {
    seedRows()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    expect(screen.getAllByLabelText('Row key')).toHaveLength(2)
    expect(screen.getAllByLabelText('Row value')).toHaveLength(2)
  })

  it('prefills key and value inputs from stored row data', () => {
    seedRows()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    const keyInputs = screen.getAllByLabelText<HTMLInputElement>('Row key')
    const valInputs = screen.getAllByLabelText<HTMLInputElement>('Row value')
    expect(keyInputs[0]).toHaveValue('name')
    expect(valInputs[0]).toHaveValue('Alice')
    expect(keyInputs[1]).toHaveValue('email')
    expect(valInputs[1]).toHaveValue('alice@example.com')
  })

  it('adds a new blank enabled row when Add Row is clicked', async () => {
    const user = userEvent.setup()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    await user.click(screen.getByRole('button', { name: 'Add Row' }))
    const rows = useUIStore.getState().formRows[TAB_ID]
    expect(rows).toHaveLength(1)
    expect(rows[0].key).toBe('')
    expect(rows[0].value).toBe('')
    expect(rows[0].enabled).toBe(true)
  })

  // ── Interactions ──────────────────────────────────────────────────────────

  it('updates the key in the store when a key input changes', async () => {
    const user = userEvent.setup()
    seedRows()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    const keyInput = screen.getAllByLabelText('Row key')[0]
    await user.clear(keyInput)
    await user.type(keyInput, 'username')
    expect(useUIStore.getState().formRows[TAB_ID][0].key).toBe('username')
  })

  it('updates the value in the store when a value input changes', async () => {
    const user = userEvent.setup()
    seedRows()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    const valInput = screen.getAllByLabelText('Row value')[0]
    await user.clear(valInput)
    await user.type(valInput, 'Bob')
    expect(useUIStore.getState().formRows[TAB_ID][0].value).toBe('Bob')
  })

  it('editing the second row key does not affect the first row', async () => {
    const user = userEvent.setup()
    seedRows()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    const keyInputs = screen.getAllByLabelText('Row key')
    await user.clear(keyInputs[1])
    await user.type(keyInputs[1], 'other')
    const rows = useUIStore.getState().formRows[TAB_ID]
    expect(rows[0].key).toBe('name')
    expect(rows[1].key).toBe('other')
  })

  // ── Sent as (typed values) ─────────────────────────────────────────────────

  it('shows each row\'s type, with a typed row read from the stored value', () => {
    useUIStore.setState({
      formRows: {
        [TAB_ID]: [
          { id: 'row-1', key: 'name', value: 'Alice', enabled: true },
          { id: 'row-2', key: 'age', value: '30', enabled: true, literal: true },
        ],
      },
    })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    expect(screen.getByRole('combobox', { name: 'Sent as for name' })).toHaveTextContent('Text')
    expect(screen.getByRole('combobox', { name: 'Sent as for age' })).toHaveTextContent('Number')
  })

  it('sends a row as a number once its type is changed to Number', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ formRows: { [TAB_ID]: [{ id: 'row-1', key: 'age', value: '30', enabled: true }] } })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    await user.click(screen.getByRole('combobox', { name: 'Sent as for age' }))
    await user.click(await screen.findByRole('option', { name: 'Number' }))
    expect(useUIStore.getState().formRows[TAB_ID][0]).toMatchObject({ value: '30', literal: true })
  })

  // ── Disabled/loading state — checkbox ──────────────────────────────────────

  it('toggles a row to disabled when its checkbox is unchecked', async () => {
    const user = userEvent.setup()
    seedRows()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    const checkboxes = screen.getAllByRole('checkbox')
    await user.click(checkboxes[0])
    expect(useUIStore.getState().formRows[TAB_ID][0].enabled).toBe(false)
  })

  it('toggles a row back to enabled when its checkbox is clicked twice', async () => {
    const user = userEvent.setup()
    seedRows()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    const checkboxes = screen.getAllByRole('checkbox')
    await user.click(checkboxes[0])
    await user.click(checkboxes[0])
    expect(useUIStore.getState().formRows[TAB_ID][0].enabled).toBe(true)
  })

  // ── Error handling — remove ───────────────────────────────────────────────

  it('removes the correct row when its Remove button is clicked', async () => {
    const user = userEvent.setup()
    seedRows()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    const removeButtons = screen.getAllByRole('button', { name: /Remove row/i })
    await user.click(removeButtons[0])
    const rows = useUIStore.getState().formRows[TAB_ID]
    expect(rows).toHaveLength(1)
    expect(rows[0].id).toBe('row-2')
  })

  // ── DTO field metadata ─────────────────────────────────────────────────────

  it('shows the type hint when a row key matches a DTO field', () => {
    useUIStore.setState({
      formRows: { [TAB_ID]: [{ id: 'r1', key: 'name', value: '', enabled: true }] },
    })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[REQUIRED_STRING_FIELD]} />)
    expect(screen.getByText('string')).toBeInTheDocument()
  })

  it('shows a "required" tag when a row key matches a required DTO field', () => {
    useUIStore.setState({
      formRows: { [TAB_ID]: [{ id: 'r1', key: 'name', value: '', enabled: true }] },
    })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[REQUIRED_STRING_FIELD]} />)
    expect(screen.getByText('required')).toBeInTheDocument()
  })

  it('does not show a "required" tag for a non-required DTO field', () => {
    useUIStore.setState({
      formRows: { [TAB_ID]: [{ id: 'r1', key: 'age', value: '', enabled: true }] },
    })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[OPTIONAL_INTEGER_FIELD]} />)
    expect(screen.queryByText('required')).not.toBeInTheDocument()
  })

  it('shows the type hint for an integer field', () => {
    useUIStore.setState({
      formRows: { [TAB_ID]: [{ id: 'r1', key: 'age', value: '', enabled: true }] },
    })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[OPTIONAL_INTEGER_FIELD]} />)
    expect(screen.getByText('integer')).toBeInTheDocument()
  })

  it('does not show type hint when the row key does not match any DTO field', () => {
    useUIStore.setState({
      formRows: { [TAB_ID]: [{ id: 'r1', key: 'unknown_field', value: '', enabled: true }] },
    })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[REQUIRED_STRING_FIELD]} />)
    expect(screen.queryByText('string')).not.toBeInTheDocument()
    expect(screen.queryByText('required')).not.toBeInTheDocument()
  })

  // ── Variable autocomplete ──────────────────────────────────────────────────

  // ── Object and List rows ───────────────────────────────────────────────────

  function seedNestedRows() {
    useUIStore.setState({
      formRows: {
        [TAB_ID]: [
          { id: 'row-1', key: 'address', value: '{"city":"Cairo","zip":"11511"}', enabled: true, literal: true },
          { id: 'row-2', key: 'items', value: '[{"sku":"A","qty":2}]', enabled: true, literal: true },
        ],
      },
    })
  }

  it('shows an Object or List as its fields or items under it instead of a JSON box', () => {
    seedNestedRows()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    // address is open; the list's first item (also two fields) is a level deeper, so it starts closed.
    expect(screen.getAllByRole('button', { name: 'Object · 2 fields' }).map((b) => b.getAttribute('aria-expanded'))).toEqual(['true', 'false'])
    expect(screen.getByRole('button', { name: 'List · 1 item' })).toBeInTheDocument()
    expect(screen.getByDisplayValue('city')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Cairo')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('{"city":"Cairo","zip":"11511"}')).not.toBeInTheDocument()
    // A List item shows no number (WF-03); only its controls are named by its place.
    expect(screen.queryByText(/item \d/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Expand items › item 1' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByDisplayValue('sku')).not.toBeInTheDocument()
  })

  it('collapses and expands an Object with its arrow', async () => {
    const user = userEvent.setup()
    seedNestedRows()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    await user.click(screen.getByRole('button', { name: 'Collapse address' }))
    expect(screen.queryByDisplayValue('Cairo')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Expand address' }))
    expect(screen.getByDisplayValue('Cairo')).toBeInTheDocument()
  })

  it('writes an edit to a nested field back into the value its row sends', async () => {
    const user = userEvent.setup()
    seedNestedRows()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    await user.click(screen.getByRole('button', { name: 'Expand items › item 1' }))
    const qty = screen.getByDisplayValue('2')
    await user.clear(qty)
    await user.type(qty, '5')
    const items = useUIStore.getState().formRows[TAB_ID][1]
    expect(JSON.parse(items.value)).toEqual([{ sku: 'A', qty: 5 }])
    expect(screen.getByDisplayValue('5')).toBeInTheDocument()
  })

  it('adds a field to an Object and sends it once it has a key', async () => {
    const user = userEvent.setup()
    seedNestedRows()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    await user.click(screen.getByRole('button', { name: 'Add field to address' }))
    expect(screen.getByRole('button', { name: 'Object · 3 fields' })).toBeInTheDocument()
    const keys = screen.getAllByRole('combobox', { name: 'Row key in address' })
    expect(keys).toHaveLength(3)
    await user.type(keys[2], 'country')
    const address = useUIStore.getState().formRows[TAB_ID][0]
    expect(JSON.parse(address.value)).toEqual({ city: 'Cairo', zip: '11511', country: '' })
  })

  it('removes and disables nested fields without losing the rest of the value', async () => {
    const user = userEvent.setup()
    seedNestedRows()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    await user.click(screen.getByRole('checkbox', { name: 'Enable row address › zip' }))
    expect(JSON.parse(useUIStore.getState().formRows[TAB_ID][0].value)).toEqual({ city: 'Cairo' })
    await user.click(screen.getByRole('button', { name: 'Remove row address › city' }))
    expect(JSON.parse(useUIStore.getState().formRows[TAB_ID][0].value)).toEqual({})
    expect(screen.getByRole('button', { name: 'Object · 1 field' })).toBeInTheDocument()
  })

  it('names a nested row\'s controls by their path so address › street is not a top-level street', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      formRows: {
        [TAB_ID]: [
          { id: 'row-1', key: 'street', value: 'Main', enabled: true },
          { id: 'row-2', key: 'address', value: '{"street":"Side"}', enabled: true, literal: true },
        ],
      },
    })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    expect(screen.getByRole('combobox', { name: 'Row value' })).toHaveValue('Main')
    expect(screen.getByRole('combobox', { name: 'Row value of address › street' })).toHaveValue('Side')
    expect(screen.getByRole('combobox', { name: 'Row key in address' })).toHaveValue('street')
    expect(screen.getByRole('combobox', { name: 'Sent as for address › street' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove row address › street' }))
    expect(screen.queryByRole('combobox', { name: 'Row value of address › street' })).not.toBeInTheDocument()
  })

  it('stops growing the indent rails past four levels so the key input keeps its room', () => {
    const deep = (level: number): string => (level === 0 ? '1' : `{"k${level}":${deep(level - 1)}}`)
    useUIStore.setState({ formRows: { [TAB_ID]: [{ id: 'row-1', key: 'a', value: deep(7), enabled: true, literal: true }] } })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    // Open every level, then count the rails on the deepest row.
    for (let i = 0; i < 8; i++) {
      screen.queryAllByRole('button', { name: /^Expand / }).forEach((b) => fireEvent.click(b))
    }
    const keys = screen.getAllByRole('combobox', { name: /^Row key in / })
    const deepest = keys[keys.length - 1]
    expect(deepest).toHaveAccessibleName(/a › k7 › k6 › k5 › k4 › k3 › k2$/)
    const rails = deepest.closest('div.flex')?.querySelectorAll('span[aria-hidden="true"].border-l')
    expect(rails?.length).toBe(4)
  })

  it('opens a row changed to Object, ready for its first field', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ formRows: { [TAB_ID]: [{ id: 'row-1', key: 'meta', value: 'x', enabled: true }] } })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    await user.click(screen.getByRole('combobox', { name: 'Sent as for meta' }))
    await user.click(await screen.findByRole('option', { name: 'Object' }))
    expect(screen.getByRole('button', { name: 'Object · 0 fields' })).toHaveAttribute('aria-expanded', 'true')
    await user.click(screen.getByRole('button', { name: 'Add field to meta' }))
    expect(screen.getByRole('button', { name: 'Object · 1 field' })).toBeInTheDocument()
  })

  it('opens the variable autocomplete dropdown when typing {{ into a row value', async () => {
    const user = userEvent.setup()
    seedRows()
    useAuthStore.setState({ token: mockToken, user: mockUser })
    setMockGlobalVariables([{ key: 'apiKey', value: 'secret' }])
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    const valInput = screen.getAllByLabelText('Row value')[0]
    await user.type(valInput, '{{{{') // userEvent escaping: {{ → {, so {{{{ → {{
    expect(screen.getByRole('listbox', { name: 'Variable suggestions' })).toBeInTheDocument()
  })

  it('opens the variable autocomplete dropdown when typing {{ into a row key', async () => {
    const user = userEvent.setup()
    seedRows()
    useAuthStore.setState({ token: mockToken, user: mockUser })
    setMockGlobalVariables([{ key: 'apiKey', value: 'secret' }])
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    const keyInput = screen.getAllByLabelText('Row key')[0]
    await user.type(keyInput, '{{{{')
    expect(screen.getByRole('listbox', { name: 'Variable suggestions' })).toBeInTheDocument()
  })
})

describe('FormBodyEditor — source-managed endpoint (ADR 038 §3–§4)', () => {
  beforeEach(() => resetUIStore())

  function seedMerged() {
    useUIStore.setState({
      formRows: {
        [TAB_ID]: [
          { id: 'row-name', key: 'name', value: 'Jane', enabled: true },
          { id: 'row-legacy', key: 'legacy', value: 'x', enabled: true },
          { id: 'row-age', key: 'age', value: '0', enabled: true, literal: true, sample: true },
        ],
      },
    })
  }

  function renderManaged(fieldNotes: Record<string, string> | null = null) {
    renderWithProviders(
      <FormBodyEditor tabId={TAB_ID} dtoFields={[REQUIRED_STRING_FIELD, OPTIONAL_INTEGER_FIELD]} hasDTO managed fieldNotes={fieldNotes} />,
    )
  }

  it('shows a sample as one, without a Remove, and a typed value makes it the team value', async () => {
    const user = userEvent.setup()
    seedMerged()
    renderManaged()

    const sample = screen.getByRole('combobox', { name: 'Row value (sample)' })
    expect(sample).toHaveValue('0')
    expect(sample).toHaveClass('text-muted-foreground')
    // A word for screen readers at every width; an icon stands in for it when narrow.
    expect(screen.getAllByText('sample')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Remove row age' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove row name' })).toBeInTheDocument()

    await user.type(sample, '7')
    const age = useUIStore.getState().formRows[TAB_ID].find((r) => r.id === 'row-age')!
    expect(age).toMatchObject({ value: '07' })
    expect(age.sample).toBeUndefined()
  })

  it('makes a sample the team value when it is switched on or off', async () => {
    const user = userEvent.setup()
    seedMerged()
    renderManaged()
    await user.click(screen.getByRole('checkbox', { name: 'Enable row age' }))
    const age = useUIStore.getState().formRows[TAB_ID].find((r) => r.id === 'row-age')!
    expect(age.enabled).toBe(false)
    expect(age.sample).toBeUndefined()
  })

  it('marks a key the request schema no longer has, only for a managed endpoint', () => {
    seedMerged()
    const { unmount } = renderWithProviders(
      <FormBodyEditor tabId={TAB_ID} dtoFields={[REQUIRED_STRING_FIELD, OPTIONAL_INTEGER_FIELD]} hasDTO managed />,
    )
    expect(screen.getAllByText('not in the contract')).toHaveLength(1)
    unmount()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[REQUIRED_STRING_FIELD, OPTIONAL_INTEGER_FIELD]} hasDTO />)
    expect(screen.queryByText('not in the contract')).not.toBeInTheDocument()
  })

  it('shows the team note of a field under its row and reads it with the value', () => {
    seedMerged()
    renderManaged({ 'body:name': 'Legal name, as on the ID', 'query:name': 'Not this one' })
    expect(screen.getByText('Legal name, as on the ID')).toBeInTheDocument()
    expect(screen.queryByText('Not this one')).not.toBeInTheDocument()
    expect(screen.getAllByRole('combobox', { name: 'Row value' })[0]).toHaveAccessibleDescription('Team note: Legal name, as on the ID')
  })
})

const TAB_ID_422 = 'form-body-editor-422-tab'

describe('FormBodyEditor — 422 marks', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
  })

  function seedResponse(response: ExecutionResponse | null) {
    useExecutionStore.setState({
      tabs: { [TAB_ID_422]: { status: 'success', response, error: null, lastExecutedRequest: null } },
    })
  }

  function rowByKey(key: string) {
    return (
      screen
        .getAllByLabelText('Row key')
        .find((input) => (input as HTMLInputElement).value === key)
        ?.closest('div.group\\/mark') ?? null
    )
  }

  function valueInputOf(row: Element | null) {
    return row
      ? screen.getAllByLabelText('Row value').find((input) => input.closest('div.group\\/mark') === row) ?? null
      : null
  }

  it('marks a top-level row a 422 names', () => {
    useUIStore.setState({
      formRows: {
        [TAB_ID_422]: [
          { id: 'row-name', key: 'name', value: 'Alice', enabled: true },
          { id: 'row-email', key: 'email', value: 'alice@example.com', enabled: true },
        ],
      },
    })
    seedResponse({
      status: 422,
      statusText: 'Unprocessable',
      headers: {},
      body: JSON.stringify({ errors: { name: ['The name field is required.'] } }),
      durationMs: 10,
    })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID_422} dtoFields={[]} />)

    const nameRow = rowByKey('name')
    const emailRow = rowByKey('email')
    expect(nameRow).toHaveAttribute('title', 'The name field is required.')
    expect(emailRow).not.toHaveAttribute('title')
    const nameVal = valueInputOf(nameRow)
    const errorId = nameVal!.getAttribute('aria-describedby')?.split(' ').find((id) => id.endsWith('-error'))
    expect(errorId).toBeDefined()
    expect(document.getElementById(errorId!)?.textContent).toBe('The name field is required.')
  })

  it('marks a nested field and its closed parent', async () => {
    useUIStore.setState({
      formRows: { [TAB_ID_422]: [{ id: 'row-address', key: 'address', value: '{"street":"Side"}', enabled: true, literal: true }] },
    })
    seedResponse({
      status: 422,
      statusText: 'Unprocessable',
      headers: {},
      body: JSON.stringify({ errors: { 'address.street': ['Street is required'] } }),
      durationMs: 10,
    })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID_422} dtoFields={[]} />)

    const streetVal = screen.getByRole('combobox', { name: 'Row value of address › street' })
    expect(streetVal.closest('[title]')).toHaveAttribute('title', 'Street is required')

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Collapse address' }))
    expect(rowByKey('address')).toHaveAttribute('title', 'Street is required')
  })

  it('maps a list item path', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      formRows: { [TAB_ID_422]: [{ id: 'row-items', key: 'items', value: '[{"name":"X"}]', enabled: true, literal: true }] },
    })
    seedResponse({
      status: 422,
      statusText: 'Unprocessable',
      headers: {},
      body: JSON.stringify({ errors: { 'items.0.name': ['Name is required'] } }),
      durationMs: 10,
    })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID_422} dtoFields={[]} />)

    await user.click(screen.getByRole('button', { name: 'Expand items › item 1' }))
    const nameVal = screen.getByRole('combobox', { name: 'Row value of items › item 1 › name' })
    expect(nameVal.closest('[title]')).toHaveAttribute('title', 'Name is required')
  })

  it('shows no marks for a 200 response or a saved example', () => {
    useUIStore.setState({
      formRows: { [TAB_ID_422]: [{ id: 'row-name', key: 'name', value: 'Alice', enabled: true }] },
    })
    // A 422 does mark the row — this assertion is what fails without the change.
    seedResponse({
      status: 422,
      statusText: 'Unprocessable',
      headers: {},
      body: JSON.stringify({ errors: { name: ['The name field is required.'] } }),
      durationMs: 10,
    })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID_422} dtoFields={[]} />)
    expect(rowByKey('name')).toHaveAttribute('title', 'The name field is required.')

    // Switching away from an unsent 422 clears the mark.
    act(() => {
      seedResponse({
        status: 200,
        statusText: 'OK',
        headers: {},
        body: JSON.stringify({ errors: { name: ['x'] } }),
        durationMs: 11,
      })
    })
    expect(rowByKey('name')).not.toHaveAttribute('title')

    // A saved example's 422 never marks.
    act(() => {
      seedResponse({
        status: 422,
        statusText: 'Unprocessable',
        headers: {},
        body: JSON.stringify({ errors: { name: ['x'] } }),
        saved: true,
        durationMs: 12,
      })
    })
    expect(rowByKey('name')).not.toHaveAttribute('title')
  })

  it('editing a marked row clears its mark but not the others, until the next response', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      formRows: {
        [TAB_ID_422]: [
          { id: 'row-name', key: 'name', value: 'Alice', enabled: true },
          { id: 'row-email', key: 'email', value: 'alice@example.com', enabled: true },
        ],
      },
    })
    seedResponse({
      status: 422,
      statusText: 'Unprocessable',
      headers: {},
      body: JSON.stringify({
        errors: { name: ['The name field is required.'], email: ['The email field is required.'] },
      }),
      durationMs: 10,
    })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID_422} dtoFields={[]} />)

    expect(rowByKey('name')).toHaveAttribute('title', 'The name field is required.')
    expect(rowByKey('email')).toHaveAttribute('title', 'The email field is required.')

    const nameVal = valueInputOf(rowByKey('name'))
    await user.clear(nameVal!)
    await user.type(nameVal!, 'Bob')

    expect(rowByKey('name')).not.toHaveAttribute('title')
    expect(rowByKey('email')).toHaveAttribute('title', 'The email field is required.')

    act(() => {
      seedResponse({
        status: 422,
        statusText: 'Unprocessable',
        headers: {},
        body: JSON.stringify({
          errors: { name: ['The name field is required.'], email: ['The email field is required.'] },
        }),
        durationMs: 11,
      })
    })
    expect(rowByKey('name')).toHaveAttribute('title', 'The name field is required.')
    expect(rowByKey('email')).toHaveAttribute('title', 'The email field is required.')
  })
})

// ── Field hints and enum values (UX-run-body-no-field-hints, ENUM-INPUT) ────────

function field(overrides: Partial<Field> & Pick<Field, 'id' | 'name' | 'type'>): Field {
  return { ...REQUIRED_STRING_FIELD, required: false, ...overrides }
}

const STATUS_FIELD = field({ id: 'f-status', name: 'status', type: 'enum', required: true, enum_values: ['draft', 'active', 'archived'], description: 'Where the order is in its life' })

describe('FormBodyEditor — field hints', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: mockToken, user: mockUser })
  })

  it('shows a field\'s description under its row and reads it with the value', () => {
    useUIStore.setState({ formRows: { [TAB_ID]: [{ id: 'row-1', key: 'name', value: '', enabled: true }] } })
    const described = { ...REQUIRED_STRING_FIELD, description: 'Legal name · max 255' }
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[described]} />)
    expect(screen.getByText('Legal name · max 255')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Row value' })).toHaveAccessibleDescription('Legal name · max 255')
  })

  it('shows the example, else the default, in an empty value', () => {
    useUIStore.setState({
      formRows: {
        [TAB_ID]: [
          { id: 'row-1', key: 'email', value: '', enabled: true },
          { id: 'row-2', key: 'locale', value: '', enabled: true },
          { id: 'row-3', key: 'note', value: '', enabled: true },
        ],
      },
    })
    renderWithProviders(
      <FormBodyEditor
        tabId={TAB_ID}
        dtoFields={[
          field({ id: 'f-email', name: 'email', type: 'string', example: 'jane@example.com', default_value: 'x@example.com' }),
          field({ id: 'f-locale', name: 'locale', type: 'string', default_value: 'en' }),
          field({ id: 'f-note', name: 'note', type: 'string' }),
        ]}
      />,
    )
    const [email, locale, note] = screen.getAllByRole('combobox', { name: 'Row value' })
    expect(email).toHaveAttribute('placeholder', 'e.g. jane@example.com')
    expect(locale).toHaveAttribute('placeholder', 'default: en')
    expect(note).toHaveAttribute('placeholder', 'value')
  })

  it('shows a nested field\'s type, required tag and description from its linked Resource', async () => {
    const user = userEvent.setup()
    server.use(
      http.get('*/resources/res-address/fields', () =>
        HttpResponse.json({ data: [field({ id: 'f-city', name: 'city', type: 'string', required: true, fieldable_id: 'res-address', fieldable_type: 'resource', description: 'City name' })] }),
      ),
    )
    useUIStore.setState({ formRows: { [TAB_ID]: [{ id: 'row-1', key: 'address', value: '{"city":"Cairo"}', enabled: true, literal: true }] } })
    renderWithProviders(
      <FormBodyEditor tabId={TAB_ID} dtoFields={[field({ id: 'f-address', name: 'address', type: 'object', resource_id: 'res-address' })]} />,
    )
    expect(await screen.findByText('City name')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Row value of address › city' })).toHaveAccessibleDescription('City name')
    expect(screen.getAllByText('required')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Collapse address' }))
    expect(screen.queryByText('City name')).not.toBeInTheDocument()
  })
})

describe('FormBodyEditor — enum fields (ENUM-INPUT)', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: mockToken, user: mockUser })
  })

  function seedStatus(value: string, extra: Partial<{ sample: true }> = {}) {
    useUIStore.setState({ formRows: { [TAB_ID]: [{ id: 'row-status', key: 'status', value, enabled: true, ...extra }] } })
  }

  function statusRow() {
    return useUIStore.getState().formRows[TAB_ID].find((r) => r.id === 'row-status')!
  }

  it('picks the value from a select of the allowed values', async () => {
    const user = userEvent.setup()
    seedStatus('')
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[STATUS_FIELD]} />)
    const select = screen.getByRole('combobox', { name: 'Row value' })
    expect(select).toHaveTextContent('Pick a value')
    expect(select).toHaveAccessibleDescription('Where the order is in its life')
    await user.click(select)
    expect(await screen.findByRole('option', { name: 'draft' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'archived' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Variable or custom value…' })).toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: 'active' }))
    expect(statusRow()).toMatchObject({ value: 'active' })
    expect(screen.getByRole('combobox', { name: 'Row value' })).toHaveTextContent('active')
  })

  it('takes a variable or a custom value, warns about one off the list and still keeps it', async () => {
    const user = userEvent.setup()
    seedStatus('draft')
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[STATUS_FIELD]} />)
    await user.click(screen.getByRole('combobox', { name: 'Row value' }))
    await user.click(await screen.findByRole('option', { name: 'Variable or custom value…' }))

    const input = await screen.findByDisplayValue('draft')
    await waitFor(() => expect(input).toHaveFocus())
    expect(screen.queryByText(/Not one of the allowed values/)).not.toBeInTheDocument()

    await user.clear(input)
    await user.type(input, 'deleted')
    expect(statusRow()).toMatchObject({ value: 'deleted' })
    expect(screen.getByText(/Not one of the allowed values \(draft, active, archived\)/)).toBeInTheDocument()
    expect(input).toHaveAccessibleDescription(/Not one of the allowed values/)

    fireEvent.change(input, { target: { value: '{{orderStatus}}' } })
    expect(statusRow()).toMatchObject({ value: '{{orderStatus}}' })
    expect(screen.queryByText(/Not one of the allowed values/)).not.toBeInTheDocument()
  })

  it('opens a saved value that is not allowed as a custom value, and goes back to the list', async () => {
    const user = userEvent.setup()
    seedStatus('legacy')
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[STATUS_FIELD]} />)
    expect(screen.getByDisplayValue('legacy')).toBeInTheDocument()
    expect(screen.getByText(/Not one of the allowed values/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Pick an allowed value for status' }))
    const select = screen.getByRole('combobox', { name: 'Row value' })
    expect(select).toHaveTextContent('Pick a value')
    await waitFor(() => expect(select).toHaveFocus())
    expect(statusRow()).toMatchObject({ value: '' })
    expect(screen.queryByText(/Not one of the allowed values/)).not.toBeInTheDocument()
  })

  it('keeps a value opened as custom a text input while it is cleared or made an allowed value', async () => {
    const user = userEvent.setup()
    seedStatus('legacy')
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[STATUS_FIELD]} />)
    const input = screen.getByDisplayValue('legacy')
    await user.clear(input)
    expect(input).toBeInTheDocument()
    expect(input).toHaveFocus()
    await user.type(input, 'active')
    expect(statusRow()).toMatchObject({ value: 'active' })
    expect(input).toBeInTheDocument()
    expect(input).toHaveFocus()
    expect(screen.queryByText(/Not one of the allowed values/)).not.toBeInTheDocument()
  })

  it('shows a sample enum value in the select, and a pick makes it the team value', async () => {
    const user = userEvent.setup()
    seedStatus('draft', { sample: true })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[STATUS_FIELD]} hasDTO managed />)
    const select = screen.getByRole('combobox', { name: 'Row value (sample)' })
    expect(select).toHaveTextContent('draft')
    expect(select).toHaveClass('text-muted-foreground')
    await user.click(select)
    await user.click(await screen.findByRole('option', { name: 'archived' }))
    expect(statusRow()).toMatchObject({ value: 'archived' })
    expect(statusRow().sample).toBeUndefined()
  })

  it('gives a nested enum field the select too', async () => {
    const user = userEvent.setup()
    server.use(
      http.get('*/resources/res-line/fields', () =>
        HttpResponse.json({ data: [field({ id: 'f-unit', name: 'unit', type: 'enum', enum_values: ['kg', 'pcs'], fieldable_id: 'res-line', fieldable_type: 'resource' })] }),
      ),
    )
    useUIStore.setState({ formRows: { [TAB_ID]: [{ id: 'row-lines', key: 'lines', value: '[{"unit":"kg"}]', enabled: true, literal: true }] } })
    renderWithProviders(
      <FormBodyEditor tabId={TAB_ID} dtoFields={[field({ id: 'f-lines', name: 'lines', type: 'array', resource_id: 'res-line' })]} />,
    )
    await user.click(screen.getByRole('button', { name: 'Expand lines › item 1' }))
    const select = await screen.findByRole('combobox', { name: 'Row value of lines › item 1 › unit' })
    expect(select).toHaveTextContent('kg')
    await user.click(select)
    await user.click(await screen.findByRole('option', { name: 'pcs' }))
    expect(JSON.parse(useUIStore.getState().formRows[TAB_ID][0].value)).toEqual([{ unit: 'pcs' }])
  })

  it('shows labelled values as "value — label" and sends the value (UX-sync-enum-labels)', async () => {
    const user = userEvent.setup()
    const payment = field({ id: 'f-status', name: 'status', type: 'enum', enum_values: ['1', '2', '3'], enum_labels: ['Unpaid', 'Paid', null] })
    seedStatus('2', { sample: true })
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[payment]} hasDTO managed />)
    const select = screen.getByRole('combobox', { name: 'Row value (sample)' })
    expect(select).toHaveTextContent('2 — Paid')
    await user.click(select)
    expect(await screen.findByRole('option', { name: '1 — Unpaid' })).toBeInTheDocument()
    // Picking a labelled option sends the bare value, not the label.
    await user.click(screen.getByRole('option', { name: '1 — Unpaid' }))
    expect(statusRow()).toMatchObject({ value: '1' })
    // A value without a label reads as itself.
    await user.click(screen.getByRole('combobox', { name: 'Row value' }))
    await user.click(await screen.findByRole('option', { name: '3' }))
    expect(statusRow()).toMatchObject({ value: '3' })

    seedStatus('9')
    expect(await screen.findByText(/Not one of the allowed values \(1 — Unpaid, 2 — Paid, 3\)/)).toBeInTheDocument()
  })

  it('leaves a field that is not an enum as a text input', () => {
    seedStatus('draft')
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[field({ id: 'f-status', name: 'status', type: 'string' })]} />)
    expect(screen.getByDisplayValue('draft')).toBeInTheDocument()
    expect(screen.queryByText('Pick a value')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pick an allowed value for status' })).not.toBeInTheDocument()
  })
})
