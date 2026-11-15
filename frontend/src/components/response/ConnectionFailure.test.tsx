import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConnectionFailure } from './ConnectionFailure'

describe('ConnectionFailure', () => {
  it('shows the heading and the two causes', () => {
    render(<ConnectionFailure />)
    expect(screen.getByText('Could not connect')).toBeInTheDocument()
    expect(screen.getByText('Server unreachable')).toBeInTheDocument()
    expect(screen.getByText('Blocked by the browser (CORS)')).toBeInTheDocument()
    expect(screen.queryByText(/blocking cross-origin requests/)).not.toBeInTheDocument()
  })

  it('each cause has an info tooltip', async () => {
    render(<ConnectionFailure />)
    expect(screen.getByRole('button', { name: 'About server unreachable' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'About browser block' })).toBeInTheDocument()

    const user = userEvent.setup()
    await user.hover(screen.getByRole('button', { name: 'About browser block' }))
    expect(
      await screen.findByText(/desktop app/, { selector: '[data-slot="tooltip-content"]' }),
    ).toBeInTheDocument()
  })
})