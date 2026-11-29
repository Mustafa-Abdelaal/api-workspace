import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { StepHeaderRows } from './StepHeaderRows'

describe('StepHeaderRows', () => {
  it('renders no rows and shows the Add Header affordance when empty', () => {
    render(<StepHeaderRows headers={[]} onChange={vi.fn()} suggestions={[]} />)
    expect(screen.queryByLabelText('Header name')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add header/i })).toBeInTheDocument()
  })

  it('renders one key/value input pair per row', () => {
    render(
      <StepHeaderRows
        headers={[
          { id: '1', key: 'Content-Type', value: 'application/json' },
          { id: '2', key: 'X-Custom', value: 'abc' },
        ]}
        onChange={vi.fn()}
        suggestions={[]}
      />,
    )
    const keys = screen.getAllByLabelText('Header name') as HTMLInputElement[]
    const values = screen.getAllByLabelText('Header value') as HTMLInputElement[]
    expect(keys.map((el) => el.value)).toEqual(['Content-Type', 'X-Custom'])
    expect(values.map((el) => el.value)).toEqual(['application/json', 'abc'])
  })

  it('clicking Add Header appends a new blank row', () => {
    const onChange = vi.fn()
    render(<StepHeaderRows headers={[]} onChange={onChange} suggestions={[]} />)
    fireEvent.click(screen.getByRole('button', { name: /add header/i }))
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ key: '', value: '' })])
  })

  it('editing a row key/value calls onChange with the updated row, leaving other rows untouched', () => {
    const onChange = vi.fn()
    render(
      <StepHeaderRows
        headers={[
          { id: '1', key: 'Content-Type', value: 'application/json' },
          { id: '2', key: 'X-Custom', value: 'abc' },
        ]}
        onChange={onChange}
        suggestions={[]}
      />,
    )
    fireEvent.change(screen.getAllByLabelText('Header value')[1], { target: { value: 'xyz' } })
    expect(onChange).toHaveBeenCalledWith([
      { id: '1', key: 'Content-Type', value: 'application/json' },
      { id: '2', key: 'X-Custom', value: 'xyz' },
    ])
  })

  it('clicking Remove header on one row removes only that row', () => {
    const onChange = vi.fn()
    render(
      <StepHeaderRows
        headers={[
          { id: '1', key: 'Content-Type', value: 'application/json' },
          { id: '2', key: 'X-Custom', value: 'abc' },
        ]}
        onChange={onChange}
        suggestions={[]}
      />,
    )
    fireEvent.click(screen.getAllByRole('button', { name: /remove header/i })[0])
    expect(onChange).toHaveBeenCalledWith([{ id: '2', key: 'X-Custom', value: 'abc' }])
  })

  it('disables the add/remove row buttons when disabled', () => {
    render(
      <StepHeaderRows
        headers={[{ id: '1', key: 'Content-Type', value: 'application/json' }]}
        onChange={vi.fn()}
        suggestions={[]}
        disabled
      />,
    )
    expect(screen.getByRole('button', { name: /remove header/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /add header/i })).toBeDisabled()
  })

  it('the add button reads Add header', () => {
    render(<StepHeaderRows headers={[]} onChange={vi.fn()} suggestions={[]} />)
    expect(screen.getByRole('button', { name: 'Add header' })).toBeInTheDocument()
  })

  it('the query-param add button reads Add param', () => {
    render(<StepHeaderRows headers={[]} onChange={vi.fn()} suggestions={[]} kind="query" />)
    expect(screen.getByRole('button', { name: 'Add param' })).toBeInTheDocument()
  })
})
