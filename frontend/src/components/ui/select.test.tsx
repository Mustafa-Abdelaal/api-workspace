import { describe, it, expect } from 'vitest'
import { createRef } from 'react'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select'

function renderSelect(inputRef?: React.Ref<HTMLInputElement>) {
  return renderWithProviders(
    <Select defaultValue="a" inputRef={inputRef}>
      <SelectTrigger aria-label="Test select">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="a">Option A</SelectItem>
        <SelectItem value="b">Option B</SelectItem>
      </SelectContent>
    </Select>,
  )
}

describe('Select hidden native input accessibility', () => {
  it('marks the hidden form-association input inert so it cannot be focused or exposed to assistive tech', () => {
    renderSelect()

    expect(screen.getByRole('combobox', { name: 'Test select' })).toBeInTheDocument()

    const hiddenInput = document.querySelector('input[aria-hidden="true"]')
    expect(hiddenInput).not.toBeNull()
    expect((hiddenInput as HTMLInputElement).inert).toBe(true)
  })

  it('still suppresses the hidden input when a caller passes its own inputRef', () => {
    const externalRef = createRef<HTMLInputElement>()
    renderSelect(externalRef)

    const hiddenInput = document.querySelector('input[aria-hidden="true"]')
    expect(hiddenInput).not.toBeNull()
    expect((hiddenInput as HTMLInputElement).inert).toBe(true)
    expect(externalRef.current).toBe(hiddenInput)
  })
})
