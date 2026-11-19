import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import { PathParamRows } from './PathParamRows'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'

describe('PathParamRows', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
  })

  it('renders a read-only :key label and a value input per key, in order', () => {
    renderWithProviders(
      <PathParamRows keys={['cart', 'item']} values={{ cart: '{{cartId}}' }} onChange={vi.fn()} suggestions={[]} />,
    )

    const labels = screen.getAllByText(/^:(cart|item)$/)
    expect(labels.map((el) => el.textContent)).toEqual([':cart', ':item'])
    expect(screen.getByLabelText('Path param cart value')).toHaveValue('{{cartId}}')
  })

  it('shows an empty value for a key with no stored value', () => {
    renderWithProviders(<PathParamRows keys={['item']} values={null} onChange={vi.fn()} suggestions={[]} />)

    expect(screen.getByLabelText('Path param item value')).toHaveValue('')
  })

  it('calls onChange with the key and the typed value', () => {
    const onChange = vi.fn()
    renderWithProviders(<PathParamRows keys={['cart']} values={{ cart: '' }} onChange={onChange} suggestions={[]} />)

    fireEvent.change(screen.getByLabelText('Path param cart value'), { target: { value: '42' } })

    expect(onChange).toHaveBeenCalledWith('cart', '42')
  })

  it('explains that a key comes from the URL and asks for its value', () => {
    renderWithProviders(<PathParamRows keys={['cart']} values={null} onChange={vi.fn()} suggestions={[]} />)

    expect(screen.getByText(':cart')).toHaveAttribute('title', 'From the URL. Edit the URL to rename or remove it.')
    expect(screen.getByLabelText('Path param cart value')).toHaveAttribute('placeholder', 'required')
  })

  it('renders no inputs for an empty key list', () => {
    renderWithProviders(<PathParamRows keys={[]} values={null} onChange={vi.fn()} suggestions={[]} />)

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('hints an earlier workflow variable in an empty path param placeholder', () => {
    renderWithProviders(
      <PathParamRows keys={['cart']} values={{ cart: '' }} onChange={vi.fn()} suggestions={[{ key: 'cartId', value: '', scope: 'workflow' }]} />,
    )
    expect(screen.getByLabelText('Path param cart value')).toHaveAttribute('placeholder', 'required, e.g. {{cartId}}')
  })

  it('picks the matching workflow variable when several are offered', () => {
    const suggestions: VariableSuggestion[] = [
      { key: 'userId', value: '', scope: 'workflow' },
      { key: 'cartId', value: '', scope: 'workflow' },
    ]
    renderWithProviders(
      <PathParamRows keys={['cart']} values={{ cart: '' }} onChange={vi.fn()} suggestions={suggestions} />,
    )
    expect(screen.getByLabelText('Path param cart value')).toHaveAttribute('placeholder', 'required, e.g. {{cartId}}')
  })

  it('falls back to the last workflow variable when no name matches and it is an id', () => {
    const suggestions: VariableSuggestion[] = [
      { key: 'userId', value: '', scope: 'workflow' },
      { key: 'orderId', value: '', scope: 'workflow' },
    ]
    renderWithProviders(
      <PathParamRows keys={['x']} values={{ x: '' }} onChange={vi.fn()} suggestions={suggestions} />,
    )
    expect(screen.getByLabelText('Path param x value')).toHaveAttribute('placeholder', 'required, e.g. {{orderId}}')
  })

  it('shows plain "required" when the last workflow variable is not an id', () => {
    const suggestions: VariableSuggestion[] = [{ key: 'token', value: '', scope: 'workflow' }]
    renderWithProviders(
      <PathParamRows keys={['x']} values={{ x: '' }} onChange={vi.fn()} suggestions={suggestions} />,
    )
    expect(screen.getByLabelText('Path param x value')).toHaveAttribute('placeholder', 'required')
  })

  it('keeps the required placeholder without workflow suggestions', () => {
    renderWithProviders(
      <PathParamRows keys={['cart']} values={{ cart: '' }} onChange={vi.fn()} suggestions={[{ key: 'foo', value: '', scope: 'project' }]} />,
    )
    expect(screen.getByLabelText('Path param cart value')).toHaveAttribute('placeholder', 'required')
  })
})
