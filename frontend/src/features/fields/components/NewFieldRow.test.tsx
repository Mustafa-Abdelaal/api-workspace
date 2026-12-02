import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NewFieldRow } from './NewFieldRow'
import { playEffect } from '@/lib/sakuga'
import { defaultForm } from './fieldFormUtils'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()) }))

beforeEach(() => {
  vi.mocked(playEffect).mockClear()
})

describe('NewFieldRow — array/object not yet implemented', () => {
  it('does not list array or object as selectable types', async () => {
    const user = userEvent.setup()
    render(<NewFieldRow rowId="r1" form={defaultForm()} onChange={vi.fn()} onRemove={vi.fn()} onSubmit={vi.fn()} />)

    await user.click(screen.getByRole('combobox', { name: 'New field type' }))

    expect(screen.queryByRole('option', { name: /^array$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /^object$/i })).not.toBeInTheDocument()
  })

  it('never renders internal roadmap labels like "Phase 3" in the type dropdown', async () => {
    const user = userEvent.setup()
    render(<NewFieldRow rowId="r1" form={defaultForm()} onChange={vi.fn()} onRemove={vi.fn()} onSubmit={vi.fn()} />)

    await user.click(screen.getByRole('combobox', { name: 'New field type' }))

    expect(screen.queryByText(/Phase 3/i)).not.toBeInTheDocument()
  })
})

describe('NewFieldRow — required/nullable checkboxes', () => {
  it('reports a "required" toggle via a direct click on the checkbox itself (not just the label)', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<NewFieldRow rowId="r1" form={defaultForm()} onChange={onChange} onRemove={vi.fn()} onSubmit={vi.fn()} />)

    await user.click(screen.getByRole('checkbox', { name: 'Required' }))

    expect(onChange).toHaveBeenCalledWith({ required: true })
  })

  it('reports a "nullable" toggle via a direct click on the checkbox itself', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<NewFieldRow rowId="r1" form={defaultForm()} onChange={onChange} onRemove={vi.fn()} onSubmit={vi.fn()} />)

    await user.click(screen.getByRole('checkbox', { name: 'Nullable' }))

    expect(onChange).toHaveBeenCalledWith({ nullable: true })
  })

  it('reports a "required" toggle via a click on its text label (existing UX preserved)', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<NewFieldRow rowId="r1" form={defaultForm()} onChange={onChange} onRemove={vi.fn()} onSubmit={vi.fn()} />)

    await user.click(screen.getByText('Required'))

    expect(onChange).toHaveBeenCalledWith({ required: true })
  })

  it('gives each row a unique Required/Nullable label id, scoped by rowId', () => {
    render(
      <>
        <NewFieldRow rowId="row-a" form={defaultForm()} onChange={vi.fn()} onRemove={vi.fn()} onSubmit={vi.fn()} />
        <NewFieldRow rowId="row-b" form={defaultForm()} onChange={vi.fn()} onRemove={vi.fn()} onSubmit={vi.fn()} />
      </>,
    )

    const checkboxes = screen.getAllByRole('checkbox', { name: 'Required' })
    expect(checkboxes).toHaveLength(2)
  })
})

describe('NewFieldRow — field rules tick effect', () => {
  it('ticking Nullable plays the tick effect', async () => {
    const user = userEvent.setup()
    render(<NewFieldRow rowId="r1" form={defaultForm()} onChange={vi.fn()} onRemove={vi.fn()} onSubmit={vi.fn()} />)

    const nullable = screen.getByRole('checkbox', { name: 'Nullable' })
    await user.click(nullable)

    expect(playEffect).toHaveBeenCalledOnce()
    expect(playEffect).toHaveBeenCalledWith(nullable, 'tick')
  })

  it('ticking Required via its text label plays the tick effect', async () => {
    const user = userEvent.setup()
    render(<NewFieldRow rowId="r1" form={defaultForm()} onChange={vi.fn()} onRemove={vi.fn()} onSubmit={vi.fn()} />)

    const required = screen.getByRole('checkbox', { name: 'Required' })
    await user.click(screen.getByText('Required'))

    expect(playEffect).toHaveBeenCalledOnce()
    expect(playEffect).toHaveBeenCalledWith(required, 'tick')
  })
})

describe('NewFieldRow — field rules untick effect', () => {
  it('unticking Nullable plays untick, on the visible box', async () => {
    const user = userEvent.setup()
    render(<NewFieldRow rowId="r1" form={{ ...defaultForm(), nullable: true }} onChange={vi.fn()} onRemove={vi.fn()} onSubmit={vi.fn()} />)

    const nullable = screen.getByRole('checkbox', { name: 'Nullable' })
    await user.click(nullable)

    expect(playEffect).toHaveBeenCalledOnce()
    expect(playEffect).toHaveBeenCalledWith(nullable, 'untick')
  })
})

describe('NewFieldRow — reports field edits via onChange', () => {
  it('reports the typed name', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<NewFieldRow rowId="r1" form={defaultForm()} onChange={onChange} onRemove={vi.fn()} onSubmit={vi.fn()} />)

    await user.type(screen.getByLabelText('New field name'), 'p')

    expect(onChange).toHaveBeenCalledWith({ name: 'p' })
  })

  it('shows the enum values input only once type is set to enum', () => {
    const { rerender } = render(
      <NewFieldRow rowId="r1" form={defaultForm()} onChange={vi.fn()} onRemove={vi.fn()} onSubmit={vi.fn()} />,
    )
    expect(screen.queryByLabelText('New field enum values (comma-separated)')).not.toBeInTheDocument()

    rerender(
      <NewFieldRow rowId="r1" form={{ ...defaultForm(), type: 'enum' }} onChange={vi.fn()} onRemove={vi.fn()} onSubmit={vi.fn()} />,
    )
    expect(screen.getByLabelText('New field enum values (comma-separated)')).toBeInTheDocument()
  })
})

describe('NewFieldRow — remove', () => {
  it('calls onRemove when the row\'s remove button is clicked', async () => {
    const user = userEvent.setup()
    const onRemove = vi.fn()
    render(<NewFieldRow rowId="r1" form={defaultForm()} onChange={vi.fn()} onRemove={onRemove} onSubmit={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Remove this pending field' }))

    expect(onRemove).toHaveBeenCalled()
  })
})

describe('NewFieldRow — keyboard', () => {
  it('Enter in a text input submits the pending rows once it has a name', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    const { rerender } = render(<NewFieldRow rowId="r1" form={defaultForm()} onChange={vi.fn()} onRemove={vi.fn()} onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText('New field name'), '{Enter}')
    expect(onSubmit).not.toHaveBeenCalled()

    rerender(<NewFieldRow rowId="r1" form={{ ...defaultForm(), name: 'door' }} onChange={vi.fn()} onRemove={vi.fn()} onSubmit={onSubmit} />)
    await user.type(screen.getByLabelText('New field example'), '{Enter}')
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('Escape removes the row', async () => {
    const user = userEvent.setup()
    const onRemove = vi.fn()
    render(<NewFieldRow rowId="r1" form={defaultForm()} onChange={vi.fn()} onRemove={onRemove} onSubmit={vi.fn()} />)

    await user.type(screen.getByLabelText('New field name'), '{Escape}')

    expect(onRemove).toHaveBeenCalledTimes(1)
  })
})
