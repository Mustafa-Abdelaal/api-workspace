import { beforeEach, describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser, setMockGlobalVariables } from '@/test/handlers'
import { FormBodyEditor } from './FormBodyEditor'
import type { Field } from '@/types/field'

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
    // address is open; item 0 (also two fields) is a level deeper, so it starts closed.
    expect(screen.getAllByRole('button', { name: 'Object · 2 fields' }).map((b) => b.getAttribute('aria-expanded'))).toEqual(['true', 'false'])
    expect(screen.getByRole('button', { name: 'List · 1 item' })).toBeInTheDocument()
    expect(screen.getByDisplayValue('city')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Cairo')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('{"city":"Cairo","zip":"11511"}')).not.toBeInTheDocument()
    // A List item is named by its place.
    expect(screen.getByText('item 0')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Expand item 0' })).toHaveAttribute('aria-expanded', 'false')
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
    await user.click(screen.getByRole('button', { name: 'Expand item 0' }))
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
    const keys = screen.getAllByRole('textbox', { name: 'Row key' })
    await user.type(keys[3], 'country')
    const address = useUIStore.getState().formRows[TAB_ID][0]
    expect(JSON.parse(address.value)).toEqual({ city: 'Cairo', zip: '11511', country: '' })
  })

  it('removes and disables nested fields without losing the rest of the value', async () => {
    const user = userEvent.setup()
    seedNestedRows()
    renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    await user.click(screen.getByRole('checkbox', { name: 'Enable row zip' }))
    expect(JSON.parse(useUIStore.getState().formRows[TAB_ID][0].value)).toEqual({ city: 'Cairo' })
    await user.click(screen.getByRole('button', { name: 'Remove row city' }))
    expect(JSON.parse(useUIStore.getState().formRows[TAB_ID][0].value)).toEqual({})
    expect(screen.getByRole('button', { name: 'Object · 1 field' })).toBeInTheDocument()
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
