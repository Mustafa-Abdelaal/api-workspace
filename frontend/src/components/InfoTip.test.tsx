import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { InfoTip } from './InfoTip'

describe('InfoTip', () => {
  it('names its icon, links the explanation for assistive tech and shows it on hover', async () => {
    render(<InfoTip label="username">Sent instead of the login body.</InfoTip>)

    const trigger = screen.getByRole('button', { name: 'About username' })
    expect(trigger).toHaveAccessibleDescription('Sent instead of the login body.')

    expect(trigger).toHaveClass('h-6', 'w-6')

    const user = userEvent.setup()
    await user.hover(trigger)
    expect(await screen.findByText('Sent instead of the login body.', { selector: '[data-slot="tooltip-content"]' })).toBeInTheDocument()
  })

  it('opens from the keyboard too', async () => {
    const user = userEvent.setup()
    render(<InfoTip label="username">Sent instead of the login body.</InfoTip>)

    await user.tab()
    expect(screen.getByRole('button', { name: 'About username' })).toHaveFocus()
    expect(await screen.findByText('Sent instead of the login body.', { selector: '[data-slot="tooltip-content"]' })).toBeInTheDocument()
  })
})
