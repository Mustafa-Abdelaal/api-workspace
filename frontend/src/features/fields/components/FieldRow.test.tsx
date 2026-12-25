import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FieldRow } from './FieldRow'
import { playEffect } from '@/lib/sakuga'
import type { Field } from '@/types/field'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()) }))

beforeEach(() => {
  vi.mocked(playEffect).mockClear()
})

const mockField: Field = {
  id: 'field-1',
  fieldable_id: 'dto-1',
  fieldable_type: 'dto',
  name: 'email',
  type: 'string',
  required: true,
  nullable: false,
  default_value: null,
  example: 'user@example.com',
  description: null,
  enum_values: null,
  enum_labels: null, sample_value: null, alternatives: null,
  resource_id: null,
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
}

const mockEnumField: Field = {
  ...mockField,
  id: 'field-2',
  name: 'role',
  type: 'enum',
  required: false,
  nullable: true,
  default_value: 'user',
  enum_values: ['admin', 'user'],
  enum_labels: null, sample_value: null, alternatives: null,
}

describe('FieldRow — view mode', () => {
  it('renders field name, quiet type, and a "required" word tag', () => {
    render(
      <FieldRow side="request"
        field={mockField}
        canEdit
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    expect(screen.getByText('email')).toBeInTheDocument()
    expect(screen.getByText('string')).toHaveClass('text-muted-foreground')
    expect(screen.getByText('required')).toBeInTheDocument()
  })

  // One "required" language (2026-10-04 Contract redesign): words, never the old dot / `req` / `—` glyphs.
  it('never renders the old req / dash / null glyphs', () => {
    const optionalField: Field = { ...mockField, required: false, nullable: true }
    render(<FieldRow side="request" field={optionalField} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.queryByText('req')).not.toBeInTheDocument()
    expect(screen.queryByText('—')).not.toBeInTheDocument()
    expect(screen.queryByText('null')).not.toBeInTheDocument()
    expect(screen.getByText('nullable')).toBeInTheDocument()
  })

  it('marks a response field that may be absent as "optional", and an always-present one not at all', () => {
    const { rerender } = render(
      <FieldRow side="response" field={{ ...mockField, required: false }} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} />,
    )
    expect(screen.getByText('optional')).toBeInTheDocument()
    expect(screen.queryByText('required')).not.toBeInTheDocument()

    rerender(<FieldRow side="response" field={{ ...mockField, required: true }} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.queryByText('optional')).not.toBeInTheDocument()
    expect(screen.queryByText('required')).not.toBeInTheDocument()
  })

  it('shows default, allowed values and example in the details cell', () => {
    const enumField: Field = { ...mockField, type: 'enum', default_value: 'user', enum_values: ['admin', 'user'], example: 'admin' }
    render(<FieldRow side="request" field={enumField} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByTitle('Default: user')).toBeInTheDocument()
    expect(screen.getByText('admin | user')).toBeInTheDocument()
    expect(screen.getByTitle('Example: admin')).toBeInTheDocument()
  })

  it('labels allowed values, default and example as "value — label" when the contract has labels', () => {
    const enumField: Field = { ...mockField, type: 'enum', default_value: '1', enum_values: ['1', '2'], enum_labels: ['Unpaid', 'Paid'], example: '2' }
    render(<FieldRow side="request" field={enumField} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByText('1 — Unpaid | 2 — Paid')).toBeInTheDocument()
    expect(screen.getByTitle('Default: 1 — Unpaid')).toBeInTheDocument()
    expect(screen.getByTitle('Example: 2 — Paid')).toBeInTheDocument()
  })

  it('does not render a "required" tag for an optional request field', () => {
    const optionalField: Field = { ...mockField, required: false }
    render(
      <FieldRow side="request"
        field={optionalField}
        canEdit
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    expect(screen.queryByText('required')).not.toBeInTheDocument()
  })
})

describe('FieldRow — copy name', () => {
  it('copies the field name, for readers without edit rights too', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    render(<FieldRow side="response" field={mockField} canEdit={false} onUpdate={vi.fn()} onDelete={vi.fn()} />)

    expect(screen.queryByRole('button', { name: 'Edit field email' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Copy field name email' }))
    expect(writeText).toHaveBeenCalledWith('email')
  })
})

describe('FieldRow — edit mode', () => {
  it('focuses the name input on open and returns focus to the Edit button on Cancel', async () => {
    const user = userEvent.setup()
    render(<FieldRow side="request" field={mockField} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Edit field email' }))
    expect(screen.getByRole('textbox', { name: 'Field name' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Edit field email' })).toHaveFocus()
  })

  it('Enter in an input saves, and Escape cancels back to the Edit button', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    render(<FieldRow side="request" field={mockField} canEdit onUpdate={onUpdate} onDelete={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Edit field email' }))
    await user.type(screen.getByRole('textbox', { name: 'Field name' }), '_address{Enter}')
    expect(onUpdate).toHaveBeenCalledWith('field-1', expect.objectContaining({ name: 'email_address' }))

    await user.click(screen.getByRole('button', { name: 'Edit field email' }))
    await user.type(screen.getByRole('textbox', { name: 'Field name' }), 'x{Escape}')
    expect(onUpdate).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Edit field email' })).toHaveFocus()
  })

  it('keeps Enter for newlines in the description and saves it with Ctrl+Enter', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    render(<FieldRow side="request" field={mockField} canEdit onUpdate={onUpdate} onDelete={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Edit field email' }))
    await user.type(screen.getByRole('textbox', { name: 'Description' }), 'line one{Enter}line two')
    expect(onUpdate).not.toHaveBeenCalled()

    await user.keyboard('{Control>}{Enter}{/Control}')
    expect(onUpdate).toHaveBeenCalledWith('field-1', expect.objectContaining({ description: 'line one\nline two' }))
  })

  it('does not save on Enter while the name is empty', async () => {
    const user = userEvent.setup()
    const onUpdate = vi.fn()
    render(<FieldRow side="request" field={mockField} canEdit onUpdate={onUpdate} onDelete={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Edit field email' }))
    await user.clear(screen.getByRole('textbox', { name: 'Field name' }))
    await user.keyboard('{Enter}')

    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('switches to edit mode on Edit button click', async () => {
    const { container } = render(
      <FieldRow side="request"
        field={mockField}
        canEdit
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    container.querySelector('[data-testid="field-row-field-1"]')
    // Make hover buttons visible (unhide by changing opacity via DOM)
    const editBtn = screen.getByRole('button', { name: /edit field email/i })
    fireEvent.click(editBtn)
    expect(screen.getByRole('button', { name: /save/i })).toBeInTheDocument()
    expect(screen.getByLabelText('Field name')).toBeInTheDocument()
  })

  it('Cancel returns to view mode without calling onUpdate', () => {
    const onUpdate = vi.fn()
    render(<FieldRow side="request" field={mockField} canEdit onUpdate={onUpdate} onDelete={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /edit field email/i }))
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))

    expect(screen.getByText('email')).toBeInTheDocument()
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('Save calls onUpdate with the current form values', () => {
    const onUpdate = vi.fn()
    render(<FieldRow side="request" field={mockField} canEdit onUpdate={onUpdate} onDelete={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /edit field email/i }))
    fireEvent.change(screen.getByLabelText('Field name'), {
      target: { value: 'email_address' },
    })
    fireEvent.click(screen.getByRole('button', { name: /save/i }))

    expect(onUpdate).toHaveBeenCalledWith('field-1', expect.objectContaining({ name: 'email_address' }))
  })

  it('shows a confirmation dialog and only calls onDelete after confirming (2026-08-20 audit P1-5 — field delete had no confirmation)', async () => {
    const onDelete = vi.fn()
    render(<FieldRow side="request" field={mockField} canEdit onUpdate={vi.fn()} onDelete={onDelete} />)
    fireEvent.click(screen.getByRole('button', { name: /delete field email/i }))
    const dialog = await screen.findByRole('dialog')
    expect(onDelete).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: /^delete$/i }))
    expect(onDelete).toHaveBeenCalledWith('field-1')
  })

  it('Cancel in the delete dialog does not call onDelete', async () => {
    const onDelete = vi.fn()
    render(<FieldRow side="request" field={mockField} canEdit onUpdate={vi.fn()} onDelete={onDelete} />)
    fireEvent.click(screen.getByRole('button', { name: /delete field email/i }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: /^cancel$/i }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(onDelete).not.toHaveBeenCalled()
  })

  it('shows the description in view mode, with the full text as a title for when it truncates', () => {
    render(<FieldRow side="request" field={{ ...mockField, description: 'format: email · max 255' }} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} />)
    const description = screen.getByText('format: email · max 255')
    expect(description).toHaveAttribute('title', 'format: email · max 255')
  })

  it('edits an existing description and clears it to null', () => {
    const onUpdate = vi.fn()
    const { rerender } = render(
      <FieldRow side="request" field={{ ...mockField, description: 'format: email' }} canEdit onUpdate={onUpdate} onDelete={vi.fn()} />,
    )

    fireEvent.click(screen.getByRole('button', { name: /edit field email/i }))
    expect(screen.getByLabelText('Description')).toHaveValue('format: email')
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Where receipts go' } })
    fireEvent.click(screen.getByRole('button', { name: /save/i }))
    expect(onUpdate).toHaveBeenLastCalledWith('field-1', expect.objectContaining({ description: 'Where receipts go' }))

    rerender(<FieldRow side="request" field={{ ...mockField, description: 'Where receipts go' }} canEdit onUpdate={onUpdate} onDelete={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /edit field email/i }))
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: /save/i }))
    expect(onUpdate).toHaveBeenLastCalledWith('field-1', expect.objectContaining({ description: null }))
  })

  it('keeps the newlines of a multi-line description through an edit, and caps its length', () => {
    const onUpdate = vi.fn()
    render(<FieldRow side="request" field={{ ...mockField, description: 'Billing address.\nDefaults to the account address.' }} canEdit onUpdate={onUpdate} onDelete={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /edit field email/i }))
    const description = screen.getByLabelText('Description')
    expect(description).toHaveAttribute('maxLength', '10000')
    fireEvent.change(screen.getByLabelText('Field name'), { target: { value: 'billing_email' } })
    fireEvent.click(screen.getByRole('button', { name: /save/i }))

    expect(onUpdate).toHaveBeenCalledWith('field-1', expect.objectContaining({ description: 'Billing address.\nDefaults to the account address.' }))
  })

  it('enum textarea only shown when type is enum', () => {
    render(<FieldRow side="request" field={mockField} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /edit field email/i }))
    expect(screen.queryByLabelText('Enum values (comma-separated)')).not.toBeInTheDocument()
  })

  it('enum field shows enum values input when type is enum', () => {
    render(<FieldRow side="request" field={mockEnumField} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /edit field role/i }))
    expect(screen.getByLabelText('Enum values (comma-separated)')).toBeInTheDocument()
    expect(screen.getByDisplayValue('admin, user')).toBeInTheDocument()
  })
})

describe('FieldRow — array/object not yet implemented', () => {
  it('does not list array as a selectable type', async () => {
    const user = userEvent.setup()
    render(<FieldRow side="request" field={mockField} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: /edit field email/i }))

    const typeTrigger = screen.getByRole('combobox', { name: 'Field type' })
    expect(typeTrigger).toHaveTextContent('string')

    await user.click(typeTrigger)
    expect(screen.queryByRole('option', { name: /^array$/i })).not.toBeInTheDocument()
  })

  it('does not list object as a selectable type', async () => {
    const user = userEvent.setup()
    render(<FieldRow side="request" field={mockField} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: /edit field email/i }))

    const typeTrigger = screen.getByRole('combobox', { name: 'Field type' })
    await user.click(typeTrigger)
    expect(screen.queryByRole('option', { name: /^object$/i })).not.toBeInTheDocument()
  })

  it('never renders internal roadmap labels like "Phase 3" in the type dropdown', async () => {
    const user = userEvent.setup()
    render(<FieldRow side="request" field={mockField} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: /edit field email/i }))
    await user.click(screen.getByRole('combobox', { name: 'Field type' }))

    expect(screen.queryByText(/Phase 3/i)).not.toBeInTheDocument()
  })

  it('current-phase types CAN be selected from the type Select', async () => {
    const user = userEvent.setup()
    render(<FieldRow side="request" field={mockField} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: /edit field email/i }))

    const typeTrigger = screen.getByRole('combobox', { name: 'Field type' })
    await user.click(typeTrigger)

    const integerOption = await screen.findByRole('option', { name: /^integer$/i })
    await user.click(integerOption)

    await waitFor(() => expect(typeTrigger).toHaveTextContent('integer'))
  })

  it('nullable tag is visible in view mode when field.nullable is true', () => {
    const nullableField: Field = { ...mockField, nullable: true }
    render(<FieldRow side="request" field={nullableField} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByText('nullable')).toBeInTheDocument()
  })

  it('hides Edit/Delete controls when canEdit is false', () => {
    render(<FieldRow side="request" field={mockField} canEdit={false} onUpdate={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /edit field email/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete field email/i })).not.toBeInTheDocument()
  })

  // Arrived here via a response field's "View in contract" action (2026-08-20 UX audit §19/§20).
  it('applies a highlight ring when isHighlighted is true', () => {
    render(<FieldRow side="request" field={mockField} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} isHighlighted />)
    expect(screen.getByTestId('field-row-field-1')).toHaveClass('ring-amber-500/70')
  })

  it('does not apply a highlight ring by default', () => {
    render(<FieldRow side="request" field={mockField} canEdit onUpdate={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByTestId('field-row-field-1')).not.toHaveClass('ring-amber-500/70')
  })
})

// NewFieldRow's own tests live in NewFieldRow.test.tsx.

describe('FieldRow — field rules tick effect', () => {
  it('ticking Required plays the tick effect, unticking plays untick', async () => {
    const user = userEvent.setup()
    render(
      <FieldRow side="request"
        field={{ ...mockField, required: false }}
        canEdit
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: /edit field email/i }))

    const required = screen.getByRole('checkbox', { name: 'Required' })
    await user.click(required)
    expect(playEffect).toHaveBeenCalledOnce()
    expect(playEffect).toHaveBeenCalledWith(required, 'tick')

    await user.click(required)
    expect(playEffect).toHaveBeenCalledTimes(2)
    expect(playEffect).toHaveBeenLastCalledWith(required, 'untick')
  })

  it('ticking Required via its text label plays the tick effect', async () => {
    const user = userEvent.setup()
    render(
      <FieldRow side="request"
        field={{ ...mockField, required: false }}
        canEdit
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: /edit field email/i }))

    const required = screen.getByRole('checkbox', { name: 'Required' })
    await user.click(screen.getByText('Required'))
    expect(playEffect).toHaveBeenCalledOnce()
    expect(playEffect).toHaveBeenCalledWith(required, 'tick')
  })
})
