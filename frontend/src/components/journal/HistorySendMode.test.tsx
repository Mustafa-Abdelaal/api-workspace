import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HistorySendMode } from './HistorySendMode'

describe('HistorySendMode', () => {
  it('describes each radio with its hint sentence, so a screen reader hears what the choice does', () => {
    render(<HistorySendMode mode="recorded" onChange={vi.fn()} />)
    expect(screen.getByRole('radio', { name: 'As recorded' })).toHaveAccessibleDescription(
      'Send repeats the request exactly as it was sent then',
    )
    expect(screen.getByRole('radio', { name: 'Use current settings' })).toHaveAccessibleDescription(
      /^Send uses the selected environment's address, your login's authentication and the project's default headers/,
    )
  })

  it('keeps the radio names free of the hint text', () => {
    render(<HistorySendMode mode="recorded" onChange={vi.fn()} />)
    expect(screen.getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual(['As recorded', 'Use current settings'])
  })
})
