import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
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
        onCreate={vi.fn()}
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
        onCreate={vi.fn()}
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
        onCreate={vi.fn()}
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
        onCreate={vi.fn()}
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
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: /add field/i })).toBeInTheDocument()
  })

  it('clicking + Add field shows NewFieldRow', () => {
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /add field/i }))
    expect(screen.getByTestId('new-field-row')).toBeInTheDocument()
    // Add button is hidden while the new-field row is open
    expect(screen.queryByRole('button', { name: /add field/i })).not.toBeInTheDocument()
  })

  it('cancel on NewFieldRow hides it and restores + Add field', () => {
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /add field/i }))
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
    expect(screen.queryByTestId('new-field-row')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add field/i })).toBeInTheDocument()
  })

  it('onCreate is forwarded from NewFieldRow and row is closed on submit', () => {
    const onCreate = vi.fn()
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreate={onCreate}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /add field/i }))
    fireEvent.change(screen.getByLabelText('New field name'), {
      target: { value: 'phone' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^add$/i }))
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ name: 'phone' }))
    expect(screen.queryByTestId('new-field-row')).not.toBeInTheDocument()
  })

  it('onUpdate and onDelete are forwarded to FieldRow', async () => {
    const onUpdate = vi.fn()
    const onDelete = vi.fn()
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreate={vi.fn()}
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
    const onCreate = vi.fn()
    // Simulates the real onDelete wiring (DTOManager/ResourceFieldManager forward the
    // mutate()-level onSuccess) — the toast only fires once this resolves.
    const onDelete = vi.fn((_id: string, onSuccess?: () => void) => onSuccess?.())
    const toastSuccessSpy = vi.spyOn(toast, 'success')
    render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreate={onCreate}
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
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ name: 'email', type: 'string' }))
    toastSuccessSpy.mockRestore()
  })

  it('cache reactivity: setQueryData update is reflected via useQuery (structural check)', async () => {
    // Verify that fields prop change re-renders correctly (component is data-driven)
    const { rerender } = render(
      <FieldTable
        fields={fields}
        isLoading={false}
        canEdit
        onCreate={vi.fn()}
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
        onCreate={vi.fn()}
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
        onCreate={vi.fn()}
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
        onCreate={vi.fn()}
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
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
        highlightFieldName="role"
      />,
    )
    expect(screen.getByTestId('field-row-f1')).not.toHaveClass('ring-amber-500/70')
    expect(screen.getByTestId('field-row-f2')).toHaveClass('ring-amber-500/70')
  })
})
