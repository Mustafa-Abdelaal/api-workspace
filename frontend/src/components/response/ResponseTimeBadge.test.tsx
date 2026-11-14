import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ResponseTimeBadge } from './ResponseTimeBadge'

describe('ResponseTimeBadge', () => {
  it('is plain text without a breakdown', () => {
    render(<ResponseTimeBadge durationMs={137} />)
    expect(screen.getByLabelText('Response time')).toHaveTextContent('137 ms')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('opens each phase on click', async () => {
    render(<ResponseTimeBadge durationMs={200} timings={{ dns: 3, connect: 20, tls: 50, wait: 100, download: 27 }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Response time 200 ms' }))
    for (const label of ['DNS', 'Connect', 'TLS', 'Wait', 'Download']) {
      expect(await screen.findByText(label)).toBeInTheDocument()
    }
    expect(screen.getByText('50 ms')).toBeInTheDocument()
  })

  it('hides the TLS row for plain HTTP', async () => {
    render(<ResponseTimeBadge durationMs={80} timings={{ dns: 0, connect: 10, tls: null, wait: 50, download: 20 }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Response time 80 ms' }))
    expect(await screen.findByText('Wait')).toBeInTheDocument()
    expect(screen.queryByText('TLS')).not.toBeInTheDocument()
  })
})
