import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useTypedWord } from './useTypedWord'

function Probe({ onTyped }: { onTyped: () => void }) {
  useTypedWord('naruto', onTyped)
  return (
    <div>
      <input aria-label="field" />
      <textarea aria-label="notes" />
      <div contentEditable suppressContentEditableWarning aria-label="editable" />
    </div>
  )
}

describe('useTypedWord', () => {
  it('fires when the word is typed outside a field, in any case', async () => {
    const user = userEvent.setup()
    const onTyped = vi.fn()
    render(<Probe onTyped={onTyped} />)
    await user.keyboard('NaRuTo')
    expect(onTyped).toHaveBeenCalledTimes(1)
  })

  it('finds the word after other letters and fires once per typing', async () => {
    const user = userEvent.setup()
    const onTyped = vi.fn()
    render(<Probe onTyped={onTyped} />)
    await user.keyboard('xxnarutonaruto')
    expect(onTyped).toHaveBeenCalledTimes(2)
  })

  it('ignores the word typed in an input, a textarea or an editable region', async () => {
    const user = userEvent.setup()
    const onTyped = vi.fn()
    const { getByLabelText } = render(<Probe onTyped={onTyped} />)
    await user.type(getByLabelText('field'), 'naruto')
    await user.type(getByLabelText('notes'), 'naruto')
    await user.click(getByLabelText('editable'))
    await user.keyboard('naruto')
    expect(onTyped).not.toHaveBeenCalled()
  })

  it('removes its listener on unmount', async () => {
    const user = userEvent.setup()
    const onTyped = vi.fn()
    const { unmount } = render(<Probe onTyped={onTyped} />)
    unmount()
    await user.keyboard('naruto')
    expect(onTyped).not.toHaveBeenCalled()
  })
})
