import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { handleTablistKeyDown } from './tablistKeys'

function Strip({ onPick }: { onPick: (name: string) => void }) {
  return (
    <div role="tablist" aria-label="Mode" onKeyDown={handleTablistKeyDown}>
      <button role="tab" onClick={() => onPick('form')}>Form</button>
      <button role="tab" disabled onClick={() => onPick('skipped')}>Skipped</button>
      <button role="tab" onClick={() => onPick('raw')}>Raw</button>
      <input aria-label="Filter" />
    </div>
  )
}

describe('handleTablistKeyDown', () => {
  it('moves focus to the next tab with ArrowRight and skips a disabled one, without opening it', async () => {
    const user = userEvent.setup()
    const onPick = vi.fn()
    render(<Strip onPick={onPick} />)
    screen.getByRole('tab', { name: 'Form' }).focus()

    await user.keyboard('{ArrowRight}')

    expect(screen.getByRole('tab', { name: 'Raw' })).toHaveFocus()
    expect(onPick).not.toHaveBeenCalled()

    await user.keyboard('{Enter}')
    expect(onPick).toHaveBeenCalledWith('raw')
  })

  it('ignores arrow keys held with a modifier, e.g. Alt+ArrowLeft (browser Back)', async () => {
    const user = userEvent.setup()
    render(<Strip onPick={vi.fn()} />)
    screen.getByRole('tab', { name: 'Form' }).focus()

    await user.keyboard('{Alt>}{ArrowRight}{/Alt}')

    expect(screen.getByRole('tab', { name: 'Form' })).toHaveFocus()
  })

  it('wraps around with ArrowRight on the last tab and ArrowLeft on the first', async () => {
    const user = userEvent.setup()
    render(<Strip onPick={vi.fn()} />)
    screen.getByRole('tab', { name: 'Raw' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Form' })).toHaveFocus()

    await user.keyboard('{ArrowLeft}')
    expect(screen.getByRole('tab', { name: 'Raw' })).toHaveFocus()
  })

  it('Home and End jump to the first and last tab', async () => {
    const user = userEvent.setup()
    render(<Strip onPick={vi.fn()} />)
    screen.getByRole('tab', { name: 'Form' }).focus()

    await user.keyboard('{End}')
    expect(screen.getByRole('tab', { name: 'Raw' })).toHaveFocus()
    await user.keyboard('{Home}')
    expect(screen.getByRole('tab', { name: 'Form' })).toHaveFocus()
  })

  it('leaves arrow keys alone while an input inside the strip has focus', async () => {
    const user = userEvent.setup()
    const onPick = vi.fn()
    render(<Strip onPick={onPick} />)
    screen.getByLabelText('Filter').focus()

    await user.keyboard('{ArrowLeft}')

    expect(screen.getByLabelText('Filter')).toHaveFocus()
    expect(onPick).not.toHaveBeenCalled()
  })
})
