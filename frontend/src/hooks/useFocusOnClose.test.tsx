import { describe, it, expect } from 'vitest'
import { useRef, useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useFocusOnClose } from './useFocusOnClose'

function InlineEditorHarness() {
  const [isEditing, setIsEditing] = useState(false)
  const ownerRef = useRef<HTMLButtonElement>(null)
  useFocusOnClose(isEditing, ownerRef)
  return (
    <>
      <button type="button" ref={ownerRef} onClick={() => setIsEditing(true)}>
        Rename
      </button>
      {isEditing && (
        <input
          aria-label="Name"
          autoFocus
          onKeyDown={(e) => { if (e.key === 'Escape') setIsEditing(false) }}
          onBlur={() => setIsEditing(false)}
        />
      )}
      <button type="button">Elsewhere</button>
    </>
  )
}

describe('useFocusOnClose', () => {
  it('focuses the owning control when the editor closes and focus fell to <body>', async () => {
    const user = userEvent.setup()
    render(<InlineEditorHarness />)

    await user.click(screen.getByRole('button', { name: 'Rename' }))
    expect(screen.getByLabelText('Name')).toHaveFocus()
    await user.keyboard('{Escape}')

    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rename' })).toHaveFocus()
  })

  it('leaves focus where the user moved it when the editor closes on blur', async () => {
    const user = userEvent.setup()
    render(<InlineEditorHarness />)

    await user.click(screen.getByRole('button', { name: 'Rename' }))
    await user.click(screen.getByRole('button', { name: 'Elsewhere' }))

    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus()
  })

  it('does nothing on first render when the editor starts closed', () => {
    render(<InlineEditorHarness />)
    expect(document.body).toHaveFocus()
  })
})
