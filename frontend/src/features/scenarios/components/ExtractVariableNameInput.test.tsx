import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { ExtractVariableNameInput, type ExtractTarget } from './ExtractVariableNameInput'

const targets: ExtractTarget[] = [
  { key: 'orderId', value: '', scope: 'workflow' },
  { key: 'authToken', value: 'abc', scope: 'env' },
  { key: 'tenant', value: 'acme', scope: 'project' },
]

function renderInput(overrides: Partial<React.ComponentProps<typeof ExtractVariableNameInput>> = {}) {
  const onType = vi.fn()
  const onPick = vi.fn()
  render(
    <ExtractVariableNameInput
      value=""
      onType={onType}
      onPick={onPick}
      targets={targets}
      aria-label="Variable name"
      {...overrides}
    />,
  )
  return { input: screen.getByRole('combobox', { name: 'Variable name' }), onType, onPick }
}

describe('ExtractVariableNameInput', () => {
  it('opens on focus with nothing highlighted, grouped by scope under labelled groups', () => {
    const { input } = renderInput()
    expect(input).toHaveAttribute('aria-expanded', 'false')
    fireEvent.focus(input)
    const list = screen.getByRole('listbox', { name: 'Variables to extract into' })
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(input).toHaveAttribute('aria-controls', list.id)
    expect(input).not.toHaveAttribute('aria-activedescendant')
    expect(within(list).getByRole('group', { name: 'This workflow' })).toHaveTextContent('orderId')
    expect(within(list).getByRole('group', { name: 'Project' })).toHaveTextContent('tenant')
    expect(within(list).getAllByRole('option').every((o) => o.getAttribute('aria-selected') === 'false')).toBe(true)
  })

  it('masks the value of a secret-like variable and shows the others (UX-variable-chip-secret-shown)', () => {
    const { input } = renderInput()
    fireEvent.focus(input)
    expect(screen.getByRole('option', { name: /authToken/ })).toHaveTextContent('authToken••••••••')
    expect(screen.queryByText('abc')).not.toBeInTheDocument()
    expect(screen.getByRole('option', { name: /tenant/ })).toHaveTextContent('tenantacme')
  })

  it('moves the highlight with ArrowDown/ArrowUp, wrapping up from the top, and points aria-activedescendant at it', () => {
    const { input } = renderInput()
    fireEvent.focus(input)
    const options = screen.getAllByRole('option')

    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input).toHaveAttribute('aria-activedescendant', options[0].id)
    expect(options[0]).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input).toHaveAttribute('aria-activedescendant', options[1].id)
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(input).toHaveAttribute('aria-activedescendant', options[2].id)
  })

  it('Enter picks the highlighted option with its scope', () => {
    const { input, onPick } = renderInput()
    fireEvent.focus(input)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onPick).toHaveBeenCalledWith(targets[1])
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('Enter with nothing highlighted closes the list without picking', () => {
    const { input, onPick } = renderInput()
    fireEvent.focus(input)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onPick).not.toHaveBeenCalled()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(input).toHaveAttribute('aria-expanded', 'false')
  })

  it('Escape closes the list, and ArrowDown opens it again', () => {
    const { input } = renderInput()
    fireEvent.focus(input)
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(screen.getByRole('listbox')).toBeInTheDocument()
  })

  it('closes on blur', () => {
    const { input } = renderInput()
    fireEvent.focus(input)
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    fireEvent.blur(input)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('typing reports the text and narrows the list; no match shows no list', () => {
    const { input, onType } = renderInput()
    fireEvent.change(input, { target: { value: 'ten' } })
    expect(onType).toHaveBeenCalledWith('ten')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    fireEvent.change(input, { target: { value: 'brandNew' } })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
})
