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
