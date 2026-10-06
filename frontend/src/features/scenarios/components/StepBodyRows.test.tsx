import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { StepBodyRows } from './StepBodyRows'
import type { StepBodyRowDraft } from '@/lib/stepDraft'

function renderRows(rows: StepBodyRowDraft[], onChange = vi.fn()) {
  return { onChange, ...renderWithProviders(
    <StepBodyRows rows={rows} onChange={onChange} suggestions={[]} />,
  ) }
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
})
