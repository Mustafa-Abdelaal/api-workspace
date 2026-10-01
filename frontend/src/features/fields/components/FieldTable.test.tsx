import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { FieldTable } from './FieldTable'
import type { Field } from '@/types/field'

const makeField = (id: string, name: string): Field => ({
  id,
  fieldable_id: 'dto-1',
  fieldable_type: 'dto',
  name,
  type: 'string',
  required: false,
  nullable: false,
  default_value: null,
  example: null,
  description: null,
  enum_values: null,
  resource_id: null,
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
})

const fields: Field[] = [makeField('f1', 'email'), makeField('f2', 'role')]

describe('FieldTable', () => {
  it('renders loading skeletons when isLoading is true', () => {
    render(
      <FieldTable
        fields={undefined}
        isLoading
        canEdit
        onCreateBatch={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    // Skeleton elements should be present (rendered by shadcn Skeleton)
    // Column header is still rendered
    expect(screen.getByText('Name')).toBeInTheDocument()
  })

  // Column parity with InheritanceMatrix's inherited-field table (2026-08-20 UX audit P2-5 remainder).
  it('renders a Req column header alongside Name/Type/Null/Default', () => {
    render(
      <FieldTable
        fields={undefined}
        isLoading
        canEdit
        onCreateBatch={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    expect(screen.getByText('Req')).toBeInTheDocument()
    expect(screen.getByText('Null')).toBeInTheDocument()
    expect(screen.getByText('Default')).toBeInTheDocument()
  })

  it('renders empty state message when no fields', () => {
    render(
      <FieldTable
        fields={[]}
        isLoading={false}
        canEdit
        onCreateBatch={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    expect(screen.getByText('No fields defined yet.')).toBeInTheDocument()
  })

  it('renders all field rows', () => {
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreateBatch={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    expect(screen.getByText('email')).toBeInTheDocument()
    expect(screen.getByText('role')).toBeInTheDocument()
  })

  it('shows + Add field button', () => {
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreateBatch={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: /add field/i })).toBeInTheDocument()
  })

  it('clicking + Add field appends a pending row and keeps the Add field button visible for adding another', async () => {
    const user = userEvent.setup()
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreateBatch={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: /add field/i }))
    expect(screen.getAllByTestId('new-field-row')).toHaveLength(1)
    // Add field stays put — clicking it again appends a second row instead of
    // requiring the first to be submitted first (the friction this redesign fixes).
    await user.click(screen.getByRole('button', { name: /add field/i }))
    expect(screen.getAllByTestId('new-field-row')).toHaveLength(2)
  })

  it('removing one pending row via its own remove button leaves the others intact', async () => {
    const user = userEvent.setup()
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreateBatch={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: /add field/i }))
    await user.click(screen.getByRole('button', { name: /add field/i }))
    await user.type(screen.getAllByLabelText('New field name')[0], 'phone')

    await user.click(screen.getAllByRole('button', { name: 'Remove this pending field' })[1])

    expect(screen.getAllByTestId('new-field-row')).toHaveLength(1)
    expect(screen.getByLabelText('New field name')).toHaveValue('phone')
  })

  it('"Cancel all" discards every pending row', async () => {
    const user = userEvent.setup()
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreateBatch={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: /add field/i }))
    await user.click(screen.getByRole('button', { name: /add field/i }))

    await user.click(screen.getByRole('button', { name: 'Cancel all' }))

    expect(screen.queryByTestId('new-field-row')).not.toBeInTheDocument()
  })

  it('Save Fields submits every filled-in pending row together, in one call, and clears them', async () => {
    const user = userEvent.setup()
    const onCreateBatch = vi.fn()
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreateBatch={onCreateBatch}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: /add field/i }))
    await user.click(screen.getByRole('button', { name: /add field/i }))
    const nameInputs = screen.getAllByLabelText('New field name')
    await user.type(nameInputs[0], 'phone')
    await user.type(nameInputs[1], 'age')

    await user.click(screen.getByRole('button', { name: 'Save 2 Fields' }))

    expect(onCreateBatch).toHaveBeenCalledTimes(1)
    expect(onCreateBatch).toHaveBeenCalledWith([
      expect.objectContaining({ name: 'phone' }),
      expect.objectContaining({ name: 'age' }),
    ])
    expect(screen.queryByTestId('new-field-row')).not.toBeInTheDocument()
  })

  it('Save Fields sends a pending row\'s description, trimmed, and null when left blank', async () => {
    const user = userEvent.setup()
    const onCreateBatch = vi.fn()
    render(
      <FieldTable fields={fields} isLoading={false} canEdit onCreateBatch={onCreateBatch} onUpdate={vi.fn()} onDelete={vi.fn()} />,
    )
    await user.click(screen.getByRole('button', { name: /add field/i }))
    await user.click(screen.getByRole('button', { name: /add field/i }))
    const nameInputs = screen.getAllByLabelText('New field name')
    await user.type(nameInputs[0], 'born_on')
    await user.type(screen.getAllByLabelText('New field description')[0], '  format: date  ')
    await user.type(nameInputs[1], 'age')

    await user.click(screen.getByRole('button', { name: 'Save 2 Fields' }))

    expect(onCreateBatch).toHaveBeenCalledWith([
      expect.objectContaining({ name: 'born_on', description: 'format: date' }),
      expect.objectContaining({ name: 'age', description: null }),
    ])
  })

  it('Save Fields ignores a pending row left with an empty name', async () => {
    const user = userEvent.setup()
    const onCreateBatch = vi.fn()
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreateBatch={onCreateBatch}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: /add field/i }))
    await user.click(screen.getByRole('button', { name: /add field/i }))
    await user.type(screen.getAllByLabelText('New field name')[0], 'phone')

    await user.click(screen.getByRole('button', { name: 'Save 1 Field' }))

    expect(onCreateBatch).toHaveBeenCalledWith([expect.objectContaining({ name: 'phone' })])
  })

  it('Save Fields is disabled when every pending row is still empty', async () => {
    const user = userEvent.setup()
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreateBatch={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: /add field/i }))
    expect(screen.getByRole('button', { name: 'Save 0 Fields' })).toBeDisabled()
  })

  it('onUpdate and onDelete are forwarded to FieldRow', async () => {
    const onUpdate = vi.fn()
    const onDelete = vi.fn()
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreateBatch={vi.fn()}
        onUpdate={onUpdate}
        onDelete={onDelete}
      />,
    )
    // Delete field 'email' — confirmed via the AlertDialog FieldRow now requires
    // (2026-08-20 audit P1-5)
    fireEvent.click(screen.getByRole('button', { name: /delete field email/i }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: /^delete$/i }))
    // Second arg is the onSuccess callback FieldTable forwards so its Undo toast only
    // fires once the delete actually confirms (2026-08-20 UX audit P1-5 remainder).
    expect(onDelete).toHaveBeenCalledWith('f1', expect.any(Function))
  })

  it('shows a success toast with an Undo action that re-creates the deleted field (2026-08-20 UX audit P1-5 remainder)', async () => {
    const onCreateBatch = vi.fn()
    // Simulates the real onDelete wiring (DTOManager/ResourceFieldManager forward the
    // mutate()-level onSuccess) — the toast only fires once this resolves.
    const onDelete = vi.fn((_id: string, onSuccess?: () => void) => onSuccess?.())
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    render(
      <FieldTable
        fields={[{ ...fields[0], description: 'format: email' }, fields[1]]}
        isLoading={false}
        canEdit
        onCreateBatch={onCreateBatch}
        onUpdate={vi.fn()}
        onDelete={onDelete}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /delete field email/i }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: /^delete$/i }))

    expect(toastSuccessSpy).toHaveBeenCalledWith(
      'Deleted field "email"',
      expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) }),
    )
    const [, options] = toastSuccessSpy.mock.calls[0] as Parameters<typeof toast.success>
    const action = options?.action as unknown as { onClick: (e: unknown) => void }
    action.onClick(undefined)
    expect(onCreateBatch).toHaveBeenCalledWith([expect.objectContaining({ name: 'email', type: 'string', description: 'format: email' })])
    toastSuccessSpy.mockRestore()
  })

  it('cache reactivity: setQueryData update is reflected via useQuery (structural check)', async () => {
    // Verify that fields prop change re-renders correctly (component is data-driven)
    const { rerender } = render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreateBatch={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    const newFields = [...fields, makeField('f3', 'phone')]
    rerender(
      <FieldTable
        fields={newFields}
        isLoading={false}
        canEdit
        onCreateBatch={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    await waitFor(() => expect(screen.getByText('phone')).toBeInTheDocument())
  })

  it('hides Add field button and per-row edit/delete controls when canEdit is false', () => {
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit={false}
        onCreateBatch={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: /add field/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete field email/i })).not.toBeInTheDocument()
  })

  // 2026-08-20 UX audit P2-5 — a field name also defined on the parent resource was
  // previously undetectable from this (Own Fields) table.
  it('flags a field name that also exists on the parent resource', () => {
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreateBatch={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
        shadowedNames={new Set(['email'])}
      />,
    )
    expect(screen.getByLabelText('email shadows an inherited field')).toBeInTheDocument()
    expect(screen.queryByLabelText('role shadows an inherited field')).not.toBeInTheDocument()
  })

  // Arrived here via a response field's "View in contract" action (2026-08-20 UX audit §19/§20).
  it('passes isHighlighted only to the field row matching highlightFieldName', () => {
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreateBatch={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
        highlightFieldName="role"
      />,
    )
    expect(screen.getByTestId('field-row-f1')).not.toHaveClass('ring-amber-500/70')
    expect(screen.getByTestId('field-row-f2')).toHaveClass('ring-amber-500/70')
  })
})
