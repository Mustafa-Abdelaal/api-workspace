import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { InfoTip } from './InfoTip'

describe('InfoTip', () => {
  it('names its icon, links the explanation for assistive tech and shows it on hover', async () => {
    render(<InfoTip label="username">Sent instead of the login body.</InfoTip>)

    const trigger = screen.getByRole('button', { name: 'About username' })
    expect(trigger).toHaveAccessibleDescription('Sent instead of the login body.')

    await userEvent.setup().hover(trigger)
    expect(await screen.findByText('Sent instead of the login body.', { selector: '[data-slot="tooltip-content"]' })).toBeInTheDocument()
  })
})
