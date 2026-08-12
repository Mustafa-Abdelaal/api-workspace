import { describe, it, expect } from 'vitest'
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
})
