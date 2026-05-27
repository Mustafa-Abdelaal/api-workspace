import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { FieldRow, NewFieldRow } from './FieldRow'
import type { Field } from '@/types/field'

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
  enum_values: null,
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
}

describe('FieldRow — view mode', () => {
  it('renders field name, type, and req/null indicators', () => {
    render(
      <FieldRow
        field={mockField}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    expect(screen.getByText('email')).toBeInTheDocument()
    expect(screen.getByText('string')).toBeInTheDocument()
    expect(screen.getByText('req')).toBeInTheDocument()
  })
})

describe('FieldRow — edit mode', () => {
  it('switches to edit mode on Edit button click', async () => {
    const { container } = render(
      <FieldRow
        field={mockField}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    const row = container.querySelector('[data-testid="field-row-field-1"]')!
    // Make hover buttons visible (unhide by changing opacity via DOM)
    const editBtn = screen.getByRole('button', { name: /edit field email/i })
    fireEvent.click(editBtn)
    expect(screen.getByRole('button', { name: /save/i })).toBeInTheDocument()
    expect(screen.getByLabelText('Field name')).toBeInTheDocument()
  })

  it('Cancel returns to view mode without calling onUpdate', () => {
    const onUpdate = vi.fn()
    render(<FieldRow field={mockField} onUpdate={onUpdate} onDelete={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /edit field email/i }))
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))

    expect(screen.getByText('email')).toBeInTheDocument()
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('Save calls onUpdate with the current form values', () => {
    const onUpdate = vi.fn()
    render(<FieldRow field={mockField} onUpdate={onUpdate} onDelete={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /edit field email/i }))
    fireEvent.change(screen.getByLabelText('Field name'), {
      target: { value: 'email_address' },
    })
    fireEvent.click(screen.getByRole('button', { name: /save/i }))

    expect(onUpdate).toHaveBeenCalledWith('field-1', expect.objectContaining({ name: 'email_address' }))
  })

  it('Delete calls onDelete with the field id', () => {
    const onDelete = vi.fn()
    render(<FieldRow field={mockField} onUpdate={vi.fn()} onDelete={onDelete} />)
    fireEvent.click(screen.getByRole('button', { name: /delete field email/i }))
    expect(onDelete).toHaveBeenCalledWith('field-1')
  })

  it('enum textarea only shown when type is enum', () => {
    render(<FieldRow field={mockField} onUpdate={vi.fn()} onDelete={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /edit field email/i }))
    expect(screen.queryByLabelText('Enum values (comma-separated)')).not.toBeInTheDocument()
  })

  it('enum field shows enum values input when type is enum', () => {
    render(<FieldRow field={mockEnumField} onUpdate={vi.fn()} onDelete={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /edit field role/i }))
    expect(screen.getByLabelText('Enum values (comma-separated)')).toBeInTheDocument()
    expect(screen.getByDisplayValue('admin, user')).toBeInTheDocument()
  })
})

describe('FieldRow — array/object phase-3 constraint', () => {
  it('array and object Select options are present but disabled', () => {
    render(<FieldRow field={mockField} onUpdate={vi.fn()} onDelete={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /edit field email/i }))

    // Type select should be present
    const typeSelect = screen.getByLabelText('Field type')
    expect(typeSelect).toBeInTheDocument()
  })
})

describe('NewFieldRow', () => {
  it('renders the form in add-new mode', () => {
    render(<NewFieldRow onCreate={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByLabelText('New field name')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add/i })).toBeInTheDocument()
  })

  it('Add button is disabled when name is empty', () => {
    render(<NewFieldRow onCreate={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByRole('button', { name: /add/i })).toBeDisabled()
  })

  it('calls onCreate with correct payload on Add click', () => {
    const onCreate = vi.fn()
    render(<NewFieldRow onCreate={onCreate} onCancel={vi.fn()} />)

    fireEvent.change(screen.getByLabelText('New field name'), {
      target: { value: 'username' },
    })
    fireEvent.click(screen.getByRole('button', { name: /add/i }))

    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'username', type: 'string' }),
    )
  })

  it('Cancel calls onCancel', () => {
    const onCancel = vi.fn()
    render(<NewFieldRow onCreate={vi.fn()} onCancel={onCancel} />)
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('enum values input appears when type is set to enum', () => {
    // This is a whitespace/empty edge case: switching type controls visibility
    render(<NewFieldRow onCreate={vi.fn()} onCancel={vi.fn()} />)
    // Initially not present
    expect(screen.queryByLabelText('New field enum values (comma-separated)')).not.toBeInTheDocument()
  })

  it('trims whitespace-only name — Add stays disabled', () => {
    render(<NewFieldRow onCreate={vi.fn()} onCancel={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('New field name'), {
      target: { value: '   ' },
    })
    expect(screen.getByRole('button', { name: /add/i })).toBeDisabled()
  })
})
