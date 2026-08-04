import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NewFieldRow } from './NewFieldRow'

describe('NewFieldRow — array/object not yet implemented', () => {
  it('does not list array or object as selectable types', async () => {
    const user = userEvent.setup()
    render(<NewFieldRow onCreate={vi.fn()} onCancel={vi.fn()} />)

    await user.click(screen.getByRole('combobox', { name: 'New field type' }))

    expect(screen.queryByRole('option', { name: /^array$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /^object$/i })).not.toBeInTheDocument()
  })

  it('never renders internal roadmap labels like "Phase 3" in the type dropdown', async () => {
    const user = userEvent.setup()
    render(<NewFieldRow onCreate={vi.fn()} onCancel={vi.fn()} />)

    await user.click(screen.getByRole('combobox', { name: 'New field type' }))

    expect(screen.queryByText(/Phase 3/i)).not.toBeInTheDocument()
  })
})

describe('NewFieldRow — required/nullable checkboxes', () => {
  it('toggles "required" via a direct click on the checkbox itself (not just the label)', async () => {
    const user = userEvent.setup()
    render(<NewFieldRow onCreate={vi.fn()} onCancel={vi.fn()} />)

    const reqCheckbox = screen.getByRole('checkbox', { name: 'Required' })
    expect(reqCheckbox).toHaveAttribute('aria-checked', 'false')

    await user.click(reqCheckbox)

    expect(reqCheckbox).toHaveAttribute('aria-checked', 'true')
  })

  it('toggles "nullable" via a direct click on the checkbox itself', async () => {
    const user = userEvent.setup()
    render(<NewFieldRow onCreate={vi.fn()} onCancel={vi.fn()} />)

    const nullCheckbox = screen.getByRole('checkbox', { name: 'Nullable' })
    expect(nullCheckbox).toHaveAttribute('aria-checked', 'false')

    await user.click(nullCheckbox)

    expect(nullCheckbox).toHaveAttribute('aria-checked', 'true')
  })

  it('toggles "required" via a click on its text label (existing UX preserved)', async () => {
    const user = userEvent.setup()
    render(<NewFieldRow onCreate={vi.fn()} onCancel={vi.fn()} />)

    const reqCheckbox = screen.getByRole('checkbox', { name: 'Required' })
    await user.click(screen.getByText('Required'))

    expect(reqCheckbox).toHaveAttribute('aria-checked', 'true')
  })
})

describe('NewFieldRow — create', () => {
  it('calls onCreate with the current form values when Add is clicked', async () => {
    const user = userEvent.setup()
    const onCreate = vi.fn()
    render(<NewFieldRow onCreate={onCreate} onCancel={vi.fn()} />)

    await user.type(screen.getByLabelText('New field name'), 'phone')
    await user.click(screen.getByRole('button', { name: /^add$/i }))

    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ name: 'phone', type: 'string' }))
  })
})
