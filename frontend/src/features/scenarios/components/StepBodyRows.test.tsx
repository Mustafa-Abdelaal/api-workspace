import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { StepBodyRows } from './StepBodyRows'
import type { StepBodyRowDraft } from '@/lib/stepDraft'

describe('StepBodyRows — scoped names and focus after a removal', () => {
  function ScopedRows() {
    const [rows, setRows] = useState<StepBodyRowDraft[]>([
      { id: '1', key: 'code', value: 'SAVE10', enabled: true },
      { id: '2', key: 'amount', value: '10', enabled: true },
    ])
    return <StepBodyRows stepLabel="Step 2" rows={rows} onChange={setRows} suggestions={[]} />
  }

  it('prefixes the key, value and remove names with the step', () => {
    renderWithProviders(<ScopedRows />)
    expect(screen.getAllByLabelText('Step 2 body row key')).toHaveLength(2)
    expect(screen.getAllByLabelText('Step 2 body row value')).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Step 2 remove body row' })).toHaveLength(2)
  })

  it('moves focus to the row that took the removed row’s place', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScopedRows />)
    await user.click(screen.getAllByRole('button', { name: 'Step 2 remove body row' })[0])
    expect(document.activeElement).toBe(screen.getByLabelText('Step 2 body row key'))
    expect(document.activeElement).toHaveValue('amount')
  })

  it('moves focus to the row above when the last row is removed, then to Add Row', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ScopedRows />)
    await user.click(screen.getAllByRole('button', { name: 'Step 2 remove body row' })[1])
    expect(document.activeElement).toHaveValue('code')
    await user.click(screen.getByRole('button', { name: 'Step 2 remove body row' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /add row/i }))
  })
})

function renderRows(rows: StepBodyRowDraft[], onChange = vi.fn()) {
  return { onChange, ...renderWithProviders(
    <StepBodyRows rows={rows} onChange={onChange} suggestions={[]} />,
  ) }
}

function rowForKey(key: string): HTMLElement {
  const input = screen.getByDisplayValue(key)
  let node: HTMLElement | null = input
  while (node && !node.className.includes('flex items-center gap-1')) node = node.parentElement
  if (!node) throw new Error(`row for ${key} not found`)
  return node
}

describe('StepBodyRows', () => {
  it('renders no rows and an Add Row button when empty', () => {
    renderRows([])
    expect(screen.queryAllByLabelText('Body row key')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Add Row' })).toBeInTheDocument()
  })

  it('renders a key/value input pair per row', () => {
    renderRows([
      { id: '1', key: 'code', value: 'SAVE10', enabled: true },
      { id: '2', key: 'amount', value: '10', enabled: true },
    ])
    expect(screen.getAllByLabelText('Body row key')).toHaveLength(2)
    expect(screen.getByDisplayValue('code')).toBeInTheDocument()
    expect(screen.getByDisplayValue('SAVE10')).toBeInTheDocument()
  })

  it('shows each row\'s type and retypes a row to Number', async () => {
    const user = userEvent.setup()
    const rows: StepBodyRowDraft[] = [
      { id: '1', key: 'amount', value: '10', enabled: true },
      { id: '2', key: 'vip', value: 'true', enabled: true, literal: true },
    ]
    const { onChange } = renderRows(rows)
    expect(screen.getByRole('combobox', { name: 'Sent as for amount' })).toHaveTextContent('Text')
    expect(screen.getByRole('combobox', { name: 'Sent as for vip' })).toHaveTextContent('True/false')
    await user.click(screen.getByRole('combobox', { name: 'Sent as for amount' }))
    await user.click(await screen.findByRole('option', { name: 'Number' }))
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ key: 'amount', value: '10', literal: true }),
      expect.objectContaining({ key: 'vip' }),
    ])
  })

  it('keeps a typed row typed while its value is edited, and disables the type select with the editor', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { rerender } = renderWithProviders(
      <StepBodyRows rows={[{ id: '1', key: 'qty', value: '2', enabled: true, literal: true }]} onChange={onChange} suggestions={[]} />,
    )
    await user.type(screen.getByLabelText('Body row value'), '5')
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ key: 'qty', value: '25', literal: true })])

    rerender(
      <StepBodyRows rows={[{ id: '1', key: 'qty', value: '2', enabled: true, literal: true }]} onChange={onChange} suggestions={[]} disabled />,
    )
    expect(screen.getByRole('combobox', { name: 'Sent as for qty' })).toBeDisabled()
  })

  it('clicking Add Row appends a new blank row', async () => {
    const user = userEvent.setup()
    const { onChange } = renderRows([])
    await user.click(screen.getByRole('button', { name: 'Add Row' }))
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ key: '', value: '', enabled: true }),
    ])
  })

  it('typing in the key field updates that row only', async () => {
    const user = userEvent.setup()
    const rows: StepBodyRowDraft[] = [{ id: '1', key: '', value: '', enabled: true }]
    const onChange = vi.fn()
    renderWithProviders(<StepBodyRows rows={rows} onChange={onChange} suggestions={[]} />)
    await user.type(screen.getByLabelText('Body row key'), 'x')
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ key: 'x' })])
  })

  it('unchecking the enable checkbox disables the row without removing it', async () => {
    const user = userEvent.setup()
    const rows: StepBodyRowDraft[] = [{ id: '1', key: 'code', value: 'SAVE10', enabled: true }]
    const onChange = vi.fn()
    renderWithProviders(<StepBodyRows rows={rows} onChange={onChange} suggestions={[]} />)
    await user.click(screen.getByLabelText('Enable row code'))
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ key: 'code', enabled: false })])
  })

  it('clicking the remove button removes that row', async () => {
    const user = userEvent.setup()
    const rows: StepBodyRowDraft[] = [
      { id: '1', key: 'code', value: 'SAVE10', enabled: true },
      { id: '2', key: 'amount', value: '10', enabled: true },
    ]
    const onChange = vi.fn()
    renderWithProviders(<StepBodyRows rows={rows} onChange={onChange} suggestions={[]} />)
    await user.click(screen.getAllByLabelText('Remove body row')[0])
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ key: 'amount' })])
  })

  // ── Object and List rows ───────────────────────────────────────────────────

  /** Holds the rows like a real parent does, reporting each change. */
  function StatefulRows({ initial, onRows, errors }: { initial: StepBodyRowDraft[]; onRows: (rows: StepBodyRowDraft[]) => void; errors?: Record<string, string[]> }) {
    const [rows, setRows] = useState(initial)
    return <StepBodyRows rows={rows} onChange={(next) => { setRows(next); onRows(next) }} suggestions={[]} errors={errors} />
  }

  const NESTED: StepBodyRowDraft[] = [
    { id: '1', key: 'address', value: '{"city":"Cairo"}', enabled: true, literal: true },
    { id: '2', key: 'items', value: '[{"sku":"A","qty":2}]', enabled: true, literal: true },
  ]

  it('shows an Object or List as indented rows under an open arrow instead of JSON', () => {
    renderWithProviders(<StatefulRows initial={NESTED} onRows={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Object · 1 field' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByDisplayValue('Cairo')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('{"city":"Cairo"}')).not.toBeInTheDocument()
    // A List item shows no number (WF-03); only its controls are named by its place.
    expect(screen.queryByText(/item \d/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Expand items › item 1' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('writes a nested edit back into the value its top-level row sends', async () => {
    const user = userEvent.setup()
    const onRows = vi.fn()
    renderWithProviders(<StatefulRows initial={NESTED} onRows={onRows} />)
    await user.click(screen.getByRole('button', { name: 'Expand items › item 1' }))
    const qty = screen.getByDisplayValue('2')
    await user.clear(qty)
    await user.type(qty, '5')
    const items = onRows.mock.lastCall?.[0][1] as StepBodyRowDraft
    expect(JSON.parse(items.value)).toEqual([{ sku: 'A', qty: 5 }])
  })

  it('adds an item to a List and removes a nested field', async () => {
    const user = userEvent.setup()
    const onRows = vi.fn()
    renderWithProviders(<StatefulRows initial={NESTED} onRows={onRows} />)
    await user.click(screen.getByRole('button', { name: 'Add item to items' }))
    expect(screen.getByRole('button', { name: 'List · 2 items' })).toBeInTheDocument()
    expect(JSON.parse((onRows.mock.lastCall?.[0][1] as StepBodyRowDraft).value)).toEqual([{ sku: 'A', qty: 2 }, ''])
    await user.click(screen.getByRole('button', { name: 'Remove address › city' }))
    expect(JSON.parse((onRows.mock.lastCall?.[0][0] as StepBodyRowDraft).value)).toEqual({})
  })

  it('names nested controls with the editor label and disables nested editing with the editor', () => {
    renderWithProviders(<StepBodyRows rows={NESTED} onChange={vi.fn()} suggestions={[]} label="Request Body" disabled />)
    expect(screen.getByRole('button', { name: 'Collapse Request Body address' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Add item to Request Body items' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove Request Body address › city' })).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'Sent as for Request Body address › city' })).toBeDisabled()
    // A top-level row keeps the names it had before rows could nest.
    expect(screen.getByRole('checkbox', { name: 'Enable row address' })).toBeInTheDocument()
  })

  it('names a nested row\'s inputs by their path so address › city is not a top-level city', () => {
    const rows: StepBodyRowDraft[] = [
      { id: '1', key: 'city', value: 'Giza', enabled: true },
      ...NESTED,
    ]
    renderWithProviders(<StepBodyRows rows={rows} onChange={vi.fn()} suggestions={[]} />)
    expect(screen.getByRole('combobox', { name: 'Body row value' })).toHaveValue('Giza')
    expect(screen.getByRole('combobox', { name: 'Body row value of address › city' })).toHaveValue('Cairo')
    expect(screen.getByRole('combobox', { name: 'Body row key in address' })).toHaveValue('city')
  })

  it('shows a required tag on a top-level row whose key matches a required field', () => {
    renderWithProviders(
      <StepBodyRows
        rows={[
          { id: '1', key: 'email', value: '', enabled: true },
          { id: '2', key: 'nick', value: '', enabled: true },
        ]}
        onChange={vi.fn()}
        suggestions={[]}
        fields={[{ name: 'email', required: true }, { name: 'nick', required: false }]}
      />,
    )
    const emailRow = rowForKey('email')
    const nickRow = rowForKey('nick')
    expect(within(emailRow).getByText('required')).toBeInTheDocument()
    expect(within(nickRow).queryByText('required')).not.toBeInTheDocument()
  })

  it('shows no required tag without fields', () => {
    renderWithProviders(
      <StepBodyRows rows={[{ id: '1', key: 'email', value: '', enabled: true }]} onChange={vi.fn()} suggestions={[]} />,
    )
    expect(screen.queryByText('required')).not.toBeInTheDocument()
  })

  it('shows no required tag on a nested row even when its name is required', () => {
    const rows: StepBodyRowDraft[] = [
      { id: '1', key: 'address', value: '{"email":"x"}', enabled: true, literal: true },
    ]
    renderWithProviders(
      <StepBodyRows rows={rows} onChange={vi.fn()} suggestions={[]} fields={[{ name: 'email', required: true }]} />,
    )
    // The object row opens by default, so its `email` child is actually rendered at depth 1.
    expect(screen.getByDisplayValue('email')).toBeInTheDocument()
    expect(screen.queryByText('required')).not.toBeInTheDocument()
  })

  // ── 422 marks ──────────────────────────────────────────────────────────────

  /** The row container (holds the title and the value input), found from its key input. */
  function rowDivForKey(key: string): HTMLElement {
    const keyColumn = screen.getByDisplayValue(key).closest('div.flex.items-center.gap-1')
    if (!keyColumn?.parentElement) throw new Error(`row div for ${key} not found`)
    return keyColumn.parentElement
  }

  it('marks a top-level row from errors', () => {
    renderWithProviders(
      <StepBodyRows
        rows={[
          { id: '1', key: 'email', value: '', enabled: true },
          { id: '2', key: 'name', value: 'Alice', enabled: true },
        ]}
        onChange={vi.fn()}
        suggestions={[]}
        errors={{ email: ['Taken.'] }}
      />,
    )
    const emailVal = within(rowDivForKey('email')).getByLabelText('Body row value')
    expect(emailVal).toHaveAccessibleDescription('Taken.')
    expect(within(rowDivForKey('name')).getByLabelText('Body row value')).not.toHaveAccessibleDescription()
  })

  it('marks a closed Object row through a nested error', async () => {
    const user = userEvent.setup()
    const rows: StepBodyRowDraft[] = [
      { id: '1', key: 'address', value: '{"city":"Cairo"}', enabled: true, literal: true },
    ]
    renderWithProviders(
      <StepBodyRows rows={rows} onChange={vi.fn()} suggestions={[]} errors={{ 'address.city': ['Required.'] }} />,
    )
    // The object row opens by default; close it so the mark must come through the descendant path.
    await user.click(screen.getByRole('button', { name: 'Collapse address' }))
    expect(rowDivForKey('address')).toHaveAttribute('title', 'Required.')
    // A closed Object has no value input, so the keyboard-focusable arrow carries the message (A11Y-07).
    expect(screen.getByRole('button', { name: 'Expand address' })).toHaveAccessibleDescription('Required.')
  })

  it('editing a marked row clears its mark', async () => {
    const user = userEvent.setup()
    const errors = { email: ['Taken.'] }
    renderWithProviders(
      <StatefulRows initial={[{ id: '1', key: 'email', value: '', enabled: true }]} onRows={vi.fn()} errors={errors} />,
    )
    expect(within(rowDivForKey('email')).getByLabelText('Body row value')).toHaveAccessibleDescription('Taken.')
    await user.type(within(rowDivForKey('email')).getByLabelText('Body row value'), 'a@b.com')
    expect(within(rowDivForKey('email')).getByLabelText('Body row value')).not.toHaveAccessibleDescription()
  })

  it('no errors prop marks nothing', () => {
    renderWithProviders(
      <StepBodyRows rows={[{ id: '1', key: 'email', value: '', enabled: true }]} onChange={vi.fn()} suggestions={[]} />,
    )
    expect(rowDivForKey('email')).not.toHaveAttribute('title')
    expect(within(rowDivForKey('email')).getByLabelText('Body row value')).not.toHaveAccessibleDescription()
  })
})
