import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HistorySendMode } from './HistorySendMode'

const base = { mode: 'recorded' as const, onChange: vi.fn(), environmentName: null, production: false, changeCount: 0, changeDescriptions: [], onRevertAll: vi.fn() }

describe('HistorySendMode', () => {
  it('describes each radio with its hint sentence, so a screen reader hears what the choice does', () => {
    render(<HistorySendMode {...base} />)
    expect(screen.getByRole('radio', { name: 'As recorded' })).toHaveAccessibleDescription(
      'Send repeats the request exactly as it was sent then, to the address it was sent to',
    )
    expect(screen.getByRole('radio', { name: 'Current environment' })).toHaveAccessibleDescription(
      "Send goes to the selected environment's address and adds the project's default headers",
    )
  })

  it('keeps the radio names free of the hint text and shows no sentence on screen', () => {
    render(<HistorySendMode {...base} />)
    expect(screen.getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual(['As recorded', 'Current environment'])
    expect(screen.queryByText(/Send with/)).not.toBeInTheDocument()
  })

  it('shows the environment the address lands in', () => {
    render(<HistorySendMode {...base} environmentName="Staging" />)
    expect(screen.getByText('Staging')).toBeInTheDocument()
  })

  it('shows no chip while nothing differs', () => {
    render(<HistorySendMode {...base} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('counts what differs in one chip whose hover lists up to eight and whose click reverts them all', async () => {
    const onRevertAll = vi.fn()
    const descriptions = Array.from({ length: 10 }, (_, i) => `Parameter p${i}: changed`)
    render(<HistorySendMode {...base} changeCount={10} changeDescriptions={descriptions} onRevertAll={onRevertAll} />)
    const chip = screen.getByRole('button', { name: '10 changes from the recording. Revert all' })
    expect(chip).toHaveTextContent('10')
    const title = chip.getAttribute('title') ?? ''
    expect(title.split('\n')).toHaveLength(9)
    expect(title).toContain('Parameter p7: changed')
    expect(title).not.toContain('Parameter p8')
    expect(title.endsWith('and 2 more')).toBe(true)
    await userEvent.click(chip)
    expect(onRevertAll).toHaveBeenCalledTimes(1)
  })

  it('moves the choice with the arrow keys and keeps the focus on it', async () => {
    const onChange = vi.fn()
    render(<HistorySendMode {...base} onChange={onChange} />)
    screen.getByRole('radio', { name: 'As recorded' }).focus()

    await userEvent.keyboard('{ArrowRight}')

    expect(onChange).toHaveBeenCalledWith('current')
    expect(screen.getByRole('radio', { name: 'Current environment' })).toHaveFocus()
  })
})
