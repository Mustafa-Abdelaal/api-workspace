import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HistoryLoadChip } from './HistoryLoadChip'

describe('HistoryLoadChip', () => {
  it('counts what the load changed in one chip, reverts them all on click and dismisses on its own button', async () => {
    const onRevertAll = vi.fn()
    const onDismiss = vi.fn()
    render(<HistoryLoadChip changeCount={3} descriptions={['Parameter page: added with the value 2']} warnings={[]} onRevertAll={onRevertAll} onDismiss={onDismiss} />)

    await userEvent.click(screen.getByRole('button', { name: '3 changes from loading. Revert all' }))
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss the History load mark' }))

    expect(onRevertAll).toHaveBeenCalledTimes(1)
    expect(onDismiss).toHaveBeenCalledTimes(1)
    // The sentences are on hover and for screen readers only.
    expect(screen.getByRole('status')).toHaveAttribute('title', 'Parameter page: added with the value 2')
    expect(screen.getByText(/^Loaded from History\./)).toHaveClass('sr-only')
  })

  it('lists at most eight sentences in the hover, then says how many more', () => {
    const descriptions = Array.from({ length: 11 }, (_, i) => `Header H${i}: added`)
    render(<HistoryLoadChip changeCount={11} descriptions={descriptions} warnings={[]} onRevertAll={vi.fn()} onDismiss={vi.fn()} />)
    const title = screen.getByRole('status').getAttribute('title') ?? ''
    expect(title.split('\n')).toHaveLength(9)
    expect(title.endsWith('and 3 more')).toBe(true)
  })

  it('shows a warning as an icon with its sentence on hover, and no count button when nothing changed', () => {
    render(<HistoryLoadChip changeCount={0} descriptions={[]} warnings={['Sent to a different path than the endpoint has now.']} onRevertAll={vi.fn()} onDismiss={vi.fn()} />)
    expect(screen.getByTitle('Sent to a different path than the endpoint has now.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Revert all/ })).not.toBeInTheDocument()
  })
})
