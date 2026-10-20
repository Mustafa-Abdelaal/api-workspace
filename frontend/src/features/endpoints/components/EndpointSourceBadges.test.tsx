import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { formatExactTime } from '@/lib/formatTime'
import { EndpointSourceBadges } from './EndpointSourceBadges'

describe('EndpointSourceBadges', () => {
  it('renders nothing for a hand-made endpoint', () => {
    const { container } = render(<EndpointSourceBadges source={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows "From OpenAPI" only, and explains what an import rewrites when opened', async () => {
    render(<EndpointSourceBadges source={{ key: 'GET /users/{}', removed_at: null }} />)

    expect(screen.queryByRole('button', { name: /removed from source/i })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /from openapi/i }))

    expect(await screen.findByText('Imported from an OpenAPI contract')).toBeInTheDocument()
    expect(screen.getByText('GET /users/{}')).toBeInTheDocument()
    expect(screen.getByText(/By default the next import resets this endpoint to the contract/)).toBeInTheDocument()
  })

  it('says the endpoint is managed by sync in a project with an integration', async () => {
    render(<EndpointSourceBadges source={{ key: 'GET /users/{}', removed_at: null }} managed />)

    await userEvent.click(screen.getByRole('button', { name: /from openapi/i }))

    expect(await screen.findByText(/Managed by sync: every push writes this endpoint's contract, name, description and/)).toBeInTheDocument()
    expect(screen.queryByText(/By default the next import resets this endpoint/)).not.toBeInTheDocument()
  })

  it('adds "Removed from source" for an endpoint the last push no longer included, reachable by keyboard', async () => {
    render(<EndpointSourceBadges source={{ key: 'DELETE /users/{}', removed_at: '2026-09-30T12:00:00.000000Z' }} />)

    expect(screen.getByRole('button', { name: /from openapi/i })).toBeInTheDocument()
    const removed = screen.getByRole('button', { name: /removed from source/i })
    removed.focus()
    await userEvent.keyboard('{Enter}')

    expect(await screen.findByText(/no longer\s+included this endpoint/)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(formatExactTime('2026-09-30T12:00:00.000000Z')))).toBeInTheDocument()
  })

  it('says sync deletes a removed endpoint, instead of offering Delete, in a project with an integration', async () => {
    render(<EndpointSourceBadges source={{ key: 'DELETE /users/{}', removed_at: '2026-09-30T12:00:00.000000Z' }} managed />)

    await userEvent.click(screen.getByRole('button', { name: /removed from source/i }))

    expect(await screen.findByText(/the next push from the project.s code deletes it once no contract has it/)).toBeInTheDocument()
    expect(screen.queryByText(/Delete it if the route is gone for good/)).not.toBeInTheDocument()
  })
})
