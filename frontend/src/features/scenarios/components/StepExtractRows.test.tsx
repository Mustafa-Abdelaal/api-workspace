import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StepExtractRows } from './StepExtractRows'
import type { ExtractTarget } from './ExtractVariableNameInput'

const targets: ExtractTarget[] = [
  { key: 'orderId', value: '', scope: 'workflow' },
  { key: 'authToken', value: 'abc', scope: 'env' },
  { key: 'tenant', value: 'acme', scope: 'project' },
  { key: 'apiKey', value: 'k', scope: 'global' },
]

describe('StepExtractRows', () => {
  it('renders no rows and shows the Add Extract Rule affordance when empty', () => {
    render(<StepExtractRows rows={[]} onChange={vi.fn()} targets={[]} />)
    expect(screen.queryByLabelText('Extract jsonPath')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add extract rule/i })).toBeInTheDocument()
  })

  it('renders one jsonPath/variable name per row, with a saved scope shown read-only beside the name', () => {
    render(
      <StepExtractRows
        rows={[
          { id: '1', jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' },
          { id: '2', jsonPath: 'data.id', variableKey: 'fixtureId', scope: 'project' },
          { id: '3', jsonPath: 'data.cart', variableKey: 'cartId', scope: 'workflow' },
        ]}
        onChange={vi.fn()}
        targets={[]}
      />,
    )
    const paths = screen.getAllByLabelText('Extract jsonPath') as HTMLInputElement[]
    const keys = screen.getAllByLabelText('Extract variable key') as HTMLInputElement[]
    expect(paths.map((el) => el.value)).toEqual(['data.token', 'data.id', 'data.cart'])
    expect(keys.map((el) => el.value)).toEqual(['authToken', 'fixtureId', 'cartId'])
    // No scope dropdown any more (WF-06) — only rules that write outside the workflow say where.
    expect(screen.queryByRole('combobox', { name: 'Extract scope' })).not.toBeInTheDocument()
    expect(screen.getByText('env')).toHaveAttribute('title', "Also saved to the active environment's variable")
    expect(screen.getByText('project')).toBeInTheDocument()
    expect(screen.getAllByText(/Also saved to/)).toHaveLength(2)
  })

  it("marks env and project rules as the member's personal value when they can't edit shared variables (WF-ANY-01)", () => {
    render(
      <StepExtractRows
        rows={[
          { id: '1', jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' },
          { id: '2', jsonPath: 'data.id', variableKey: 'fixtureId', scope: 'project' },
          { id: '3', jsonPath: 'data.key', variableKey: 'apiKey', scope: 'global' },
          { id: '4', jsonPath: 'data.cart', variableKey: 'cartId', scope: 'workflow' },
        ]}
        onChange={vi.fn()}
        targets={[]}
        personalWrites
      />,
    )
    const personalTitle = "Saved as your personal value (you can't edit shared variables)"
    expect(screen.getAllByTitle(personalTitle).map((el) => el.textContent)).toEqual([
      'Also saved to env · personal',
      'Also saved to project · personal',
    ])
    expect(screen.getByTitle('Also saved to your global variable')).toHaveTextContent(/^Also saved to global$/)
    expect(
      screen.getByText("Environment and project values are saved as your personal value (you can't edit shared variables)."),
    ).toBeInTheDocument()
  })

  it('shows no personal-value note when the member may edit, or no rule saves to an override', () => {
    const rows = [{ id: '1', jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' as const }]
    const { rerender } = render(<StepExtractRows rows={rows} onChange={vi.fn()} targets={[]} />)
    expect(screen.queryByText(/saved as your personal value/)).not.toBeInTheDocument()
    rerender(
      <StepExtractRows rows={[{ ...rows[0], scope: 'workflow' }]} onChange={vi.fn()} targets={[]} personalWrites />,
    )
    expect(screen.queryByText(/saved as your personal value/)).not.toBeInTheDocument()
    // baseUrl is the project's Base URL field, never an override.
    rerender(
      <StepExtractRows rows={[{ ...rows[0], variableKey: 'baseUrl' }]} onChange={vi.fn()} targets={[]} personalWrites />,
    )
    expect(screen.queryByText(/saved as your personal value/)).not.toBeInTheDocument()
    // With no environment an env rule writes nowhere.
    rerender(<StepExtractRows rows={rows} onChange={vi.fn()} targets={[]} personalWrites hasEnvironment={false} />)
    expect(screen.queryByText(/saved as your personal value/)).not.toBeInTheDocument()
  })

  it('clicking Add Extract Rule appends a new blank workflow-local row', () => {
    const onChange = vi.fn()
    render(<StepExtractRows rows={[]} onChange={onChange} targets={[]} />)
    fireEvent.click(screen.getByRole('button', { name: /add extract rule/i }))
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ jsonPath: '', variableKey: '', scope: 'workflow' }),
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
        targets={targets}
      />,
    )
    fireEvent.change(screen.getAllByLabelText('Extract jsonPath')[1], { target: { value: 'data.newId' } })
    expect(onChange).toHaveBeenCalledWith([
      { id: '1', jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' },
      { id: '2', jsonPath: 'data.newId', variableKey: 'fixtureId', scope: 'project' },
    ])
  })

  it('typing a variable name makes the rule workflow-local, even one saved to env before', () => {
    const onChange = vi.fn()
    render(
      <StepExtractRows
        rows={[{ id: '1', jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' }]}
        onChange={onChange}
        targets={targets}
      />,
    )
    fireEvent.change(screen.getByLabelText('Extract variable key'), { target: { value: 'renamedToken' } })
    expect(onChange).toHaveBeenCalledWith([
      { id: '1', jsonPath: 'data.token', variableKey: 'renamedToken', scope: 'workflow' },
    ])
  })

  it('lists existing variables by scope on focus, and picking one writes the rule to that scope', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <StepExtractRows
        rows={[{ id: '1', jsonPath: 'data.tenant', variableKey: '', scope: 'workflow' }]}
        onChange={onChange}
        targets={targets}
      />,
    )
    await user.click(screen.getByLabelText('Extract variable key'))
    const list = await screen.findByRole('listbox', { name: 'Variables to extract into' })
    expect(within(list).getByRole('group', { name: 'This workflow' })).toHaveTextContent('orderId')
    expect(within(list).getByRole('group', { name: 'Environment' })).toHaveTextContent('authToken')
    expect(within(list).getByRole('group', { name: 'Global' })).toHaveTextContent('apiKey')
    await user.click(within(list).getByRole('option', { name: /tenant/ }))
    expect(onChange).toHaveBeenLastCalledWith([
      { id: '1', jsonPath: 'data.tenant', variableKey: 'tenant', scope: 'project' },
    ])
  })

  it('Enter on a typed name keeps it workflow-local, even when it matches an existing variable (WF-06)', () => {
    const onChange = vi.fn()
    render(
      <StepExtractRows
        rows={[{ id: '1', jsonPath: 'data.token', variableKey: '', scope: 'workflow' }]}
        onChange={onChange}
        targets={targets}
      />,
    )
    const input = screen.getByLabelText('Extract variable key')
    fireEvent.change(input, { target: { value: 'token' } })
    expect(screen.getAllByRole('option')).toHaveLength(1)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith([
      { id: '1', jsonPath: 'data.token', variableKey: 'token', scope: 'workflow' },
    ])
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('narrows the list as you type; ArrowDown then Enter picks the variable', () => {
    const onChange = vi.fn()
    render(
      <StepExtractRows
        rows={[{ id: '1', jsonPath: 'data.token', variableKey: '', scope: 'workflow' }]}
        onChange={onChange}
        targets={targets}
      />,
    )
    const input = screen.getByLabelText('Extract variable key')
    fireEvent.change(input, { target: { value: 'authT' } })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChange).toHaveBeenLastCalledWith([
      { id: '1', jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' },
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
        targets={targets}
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
        targets={[]}
        disabled
      />,
    )
    expect(screen.getByLabelText('Extract jsonPath')).toBeDisabled()
    expect(screen.getByLabelText('Extract variable key')).toBeDisabled()
    expect(screen.getByRole('button', { name: /remove extract rule/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /add extract rule/i })).toBeDisabled()
  })
})
