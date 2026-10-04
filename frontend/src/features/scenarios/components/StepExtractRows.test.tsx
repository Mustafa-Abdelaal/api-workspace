import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StepExtractRows } from './StepExtractRows'

describe('StepExtractRows', () => {
  it('renders no rows and shows the Add Extract Rule affordance when empty', () => {
    render(<StepExtractRows rows={[]} onChange={vi.fn()} />)
    expect(screen.queryByLabelText('Extract jsonPath')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add extract rule/i })).toBeInTheDocument()
  })

  it('renders one jsonPath/variableKey/scope set per row', () => {
    render(
      <StepExtractRows
        rows={[
          { id: '1', jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' },
          { id: '2', jsonPath: 'data.id', variableKey: 'fixtureId', scope: 'project' },
        ]}
        onChange={vi.fn()}
      />,
    )
    const paths = screen.getAllByLabelText('Extract jsonPath') as HTMLInputElement[]
    const keys = screen.getAllByLabelText('Extract variable key') as HTMLInputElement[]
    expect(paths.map((el) => el.value)).toEqual(['data.token', 'data.id'])
    expect(keys.map((el) => el.value)).toEqual(['authToken', 'fixtureId'])
    expect(screen.getAllByRole('combobox', { name: 'Extract scope' })[0]).toHaveTextContent('env')
    expect(screen.getAllByRole('combobox', { name: 'Extract scope' })[1]).toHaveTextContent('project')
  })

  it('clicking Add Extract Rule appends a new blank row defaulting to env scope', () => {
    const onChange = vi.fn()
    render(<StepExtractRows rows={[]} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /add extract rule/i }))
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ jsonPath: '', variableKey: '', scope: 'env' }),
    ])
  })

  it('editing a row jsonPath calls onChange with the updated row, leaving other rows untouched', () => {
    const onChange = vi.fn()
    render(
      <StepExtractRows
        rows={[
          { id: '1', jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' },
          { id: '2', jsonPath: 'data.id', variableKey: 'fixtureId', scope: 'project' },
        ]}
        onChange={onChange}
      />,
    )
    fireEvent.change(screen.getAllByLabelText('Extract jsonPath')[1], { target: { value: 'data.newId' } })
    expect(onChange).toHaveBeenCalledWith([
      { id: '1', jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' },
      { id: '2', jsonPath: 'data.newId', variableKey: 'fixtureId', scope: 'project' },
    ])
  })

  it('editing a row variableKey calls onChange with the updated row', () => {
    const onChange = vi.fn()
    render(
      <StepExtractRows
        rows={[{ id: '1', jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' }]}
        onChange={onChange}
      />,
    )
    fireEvent.change(screen.getByLabelText('Extract variable key'), { target: { value: 'renamedToken' } })
    expect(onChange).toHaveBeenCalledWith([
      { id: '1', jsonPath: 'data.token', variableKey: 'renamedToken', scope: 'env' },
    ])
  })

  it('changing a row scope calls onChange with the updated row', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <StepExtractRows
        rows={[{ id: '1', jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' }]}
        onChange={onChange}
      />,
    )
    await user.click(screen.getByRole('combobox', { name: 'Extract scope' }))
    await user.click(await screen.findByRole('option', { name: 'project' }))
    expect(onChange).toHaveBeenCalledWith([
      { id: '1', jsonPath: 'data.token', variableKey: 'authToken', scope: 'project' },
    ])
  })

  it('clicking Remove extract rule on one row removes only that row', () => {
    const onChange = vi.fn()
    render(
      <StepExtractRows
        rows={[
          { id: '1', jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' },
          { id: '2', jsonPath: 'data.id', variableKey: 'fixtureId', scope: 'project' },
        ]}
        onChange={onChange}
      />,
    )
    fireEvent.click(screen.getAllByRole('button', { name: /remove extract rule/i })[0])
    expect(onChange).toHaveBeenCalledWith([
      { id: '2', jsonPath: 'data.id', variableKey: 'fixtureId', scope: 'project' },
    ])
  })

  it('disables the add/remove row buttons and inputs when disabled', () => {
    render(
      <StepExtractRows
        rows={[{ id: '1', jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' }]}
        onChange={vi.fn()}
        disabled
      />,
    )
    expect(screen.getByLabelText('Extract jsonPath')).toBeDisabled()
    expect(screen.getByLabelText('Extract variable key')).toBeDisabled()
    expect(screen.getByRole('button', { name: /remove extract rule/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /add extract rule/i })).toBeDisabled()
  })
})
