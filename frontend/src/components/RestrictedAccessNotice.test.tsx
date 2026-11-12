import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { RestrictedAccessNotice } from './RestrictedAccessNotice'
import type { RestrictedResource } from './RestrictedAccessNotice'

const stillDoMap: Record<RestrictedResource, string> = {
  variables: 'You can still use your own value for any variable: Use my own value on a row, or Override a shared variable on the Global tab. Only you get it.',
  contracts: 'You can still read every contract and send requests.',
  'default headers': "You can still send requests; edit a request's own headers in its tab (not saved).",
  'auth areas and logins': 'You can still read every area, switch your login and get a new token.',
}

const restriction = (resource: RestrictedResource) =>
  `You can view this project's ${resource}, not change them. Ask the project owner for edit access.`

const fullDescription = (resource: RestrictedResource) =>
  `${restriction(resource)} ${stillDoMap[resource]}`

describe('RestrictedAccessNotice', () => {
  // ── Happy path ─────────────────────────────────────────────────────────────

  it('renders a View only button and no long sentence is visible before interaction', () => {
    render(<RestrictedAccessNotice resource="contracts" />)
    expect(screen.getByRole('button', { name: 'View only' })).toBeInTheDocument()
    // The sr-only span has the text but it's not visible; the visible text should not contain it
    expect(screen.queryByText(/Ask the project owner/, { selector: ':not(.sr-only)' })).not.toBeInTheDocument()
  })

  it('has accessible description with the full tooltip text for screen readers', () => {
    render(<RestrictedAccessNotice resource="contracts" />)
    expect(screen.getByRole('button', { name: 'View only' })).toHaveAccessibleDescription(
      /You can still read every contract and send requests/
    )
  })

  // ── All four resources ─────────────────────────────────────────────────────

  const resources: RestrictedResource[] = [
    'variables',
    'contracts',
    'default headers',
    'auth areas and logins',
  ] as const

  it.each(resources)('tooltip for %s contains the "still do" sentence', async (resource) => {
    render(<RestrictedAccessNotice resource={resource} />)
    const button = screen.getByRole('button', { name: 'View only' })
    fireEvent.focus(button)

    // Per-resource "still do" sentence — match the exact full sentence in the second paragraph
    await screen.findByText(stillDoMap[resource])

    // Accessible description contains the full restriction + still-do text
    expect(button).toHaveAccessibleDescription(fullDescription(resource))
  })
})
