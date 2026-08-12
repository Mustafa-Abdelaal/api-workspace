import { describe, it, expect } from 'vitest'
import { createRef } from 'react'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { Checkbox } from './checkbox'

describe('Checkbox hidden native input accessibility', () => {
  it('marks the hidden form-association input inert so it cannot be focused or exposed to assistive tech', () => {
    renderWithProviders(<Checkbox aria-label="Test checkbox" />)

    expect(screen.getByRole('checkbox', { name: 'Test checkbox' })).toBeInTheDocument()

    const hiddenInput = document.querySelector('input[aria-hidden="true"]')
    expect(hiddenInput).not.toBeNull()
    expect((hiddenInput as HTMLInputElement).inert).toBe(true)
  })

  it('still suppresses the hidden input when a caller passes its own inputRef', () => {
    const externalRef = createRef<HTMLInputElement>()
    renderWithProviders(<Checkbox aria-label="Test checkbox" inputRef={externalRef} />)

    const hiddenInput = document.querySelector('input[aria-hidden="true"]')
    expect(hiddenInput).not.toBeNull()
    expect((hiddenInput as HTMLInputElement).inert).toBe(true)
    expect(externalRef.current).toBe(hiddenInput)
  })
})
