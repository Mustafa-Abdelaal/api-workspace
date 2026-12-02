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

  it('shows the time of earlier redirect hops as its own row', async () => {
    render(<ResponseTimeBadge durationMs={320} timings={{ redirects: 120, dns: 3, connect: 20, tls: 50, wait: 100, download: 27 }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Response time 320 ms' }))
    expect(await screen.findByText('Redirects')).toBeInTheDocument()
    expect(screen.getByText('120 ms')).toBeInTheDocument()
  })

  it.each([
    ['0', 0],
    ['missing (a row saved before the field existed)', undefined],
  ])('hides the Redirects row when it is %s', async (_name, redirects) => {
    render(<ResponseTimeBadge durationMs={200} timings={{ redirects, dns: 3, connect: 20, tls: 50, wait: 100, download: 27 }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Response time 200 ms' }))
    expect(await screen.findByText('Wait')).toBeInTheDocument()
    expect(screen.queryByText('Redirects')).not.toBeInTheDocument()
  })

  it('hides the TLS row for plain HTTP', async () => {
    render(<ResponseTimeBadge durationMs={80} timings={{ dns: 0, connect: 10, tls: null, wait: 50, download: 20 }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Response time 80 ms' }))
    expect(await screen.findByText('Wait')).toBeInTheDocument()
    expect(screen.queryByText('TLS')).not.toBeInTheDocument()
  })

  it.each([
    ['direct', true as const, false],
    ['proxied', undefined, true],
  ])('credits the Postboy server with the DNS lookup only when proxied (%s)', async (_name, direct, credited) => {
    render(<ResponseTimeBadge durationMs={150} timings={{ dns: 3, connect: 20, tls: null, wait: 100, download: 27, direct }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Response time 150 ms' }))
    expect(await screen.findByText('DNS')).toBeInTheDocument()
    expect(screen.queryByText(/Postboy server/) !== null).toBe(credited)
  })

  it('shows the time outside the phases as an Other row, only when there is some', async () => {
    const timings = { dns: 0, connect: 0, tls: null, wait: 100, download: 5, direct: true as const }
    const { rerender } = render(<ResponseTimeBadge durationMs={260} timings={{ ...timings, other: 155 }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Response time 260 ms' }))
    expect(await screen.findByText('Other')).toBeInTheDocument()
    expect(screen.getByText('155 ms')).toBeInTheDocument()
    expect(screen.getByText(/such as the CORS preflight/)).toBeInTheDocument()

    rerender(<ResponseTimeBadge durationMs={105} timings={timings} />)
    expect(screen.queryByText('Other')).not.toBeInTheDocument()
  })
})
