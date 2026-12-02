import { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { StepHeaderRows, type HeaderRowDraft } from './StepHeaderRows'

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

  describe('scoped names and focus after a removal', () => {
    function Harness({ initial }: { initial: HeaderRowDraft[] }) {
      const [headers, setHeaders] = useState(initial)
      return <StepHeaderRows stepLabel="Step 2" headers={headers} onChange={setHeaders} suggestions={[]} />
    }
    const threeRows: HeaderRowDraft[] = [
      { id: '1', key: 'A', value: '1' },
      { id: '2', key: 'B', value: '2' },
      { id: '3', key: 'C', value: '3' },
    ]

    it('prefixes every control with its step but keeps the visible placeholder', () => {
      render(<Harness initial={threeRows.slice(0, 1)} />)
      expect(screen.getByLabelText('Step 2 header name')).toHaveValue('A')
      expect(screen.getByLabelText('Step 2 header value')).toHaveValue('1')
      expect(screen.getByRole('button', { name: 'Step 2 remove header' })).toBeInTheDocument()
      expect(screen.getByPlaceholderText('Header name')).toBeInTheDocument()
    })

    it('moves focus to the row that took the removed row’s place', () => {
      render(<Harness initial={threeRows} />)
      fireEvent.click(screen.getAllByRole('button', { name: 'Step 2 remove header' })[1])
      expect(document.activeElement).toBe(screen.getAllByLabelText('Step 2 header name')[1])
      expect(document.activeElement).toHaveValue('C')
    })

    it('moves focus to the row above when the last row is removed', () => {
      render(<Harness initial={threeRows} />)
      fireEvent.click(screen.getAllByRole('button', { name: 'Step 2 remove header' })[2])
      expect(document.activeElement).toHaveValue('B')
    })

    it('moves focus to Add header when no row is left', () => {
      render(<Harness initial={threeRows.slice(0, 1)} />)
      fireEvent.click(screen.getByRole('button', { name: 'Step 2 remove header' }))
      expect(document.activeElement).toBe(screen.getByRole('button', { name: /add header/i }))
    })
  })
})
