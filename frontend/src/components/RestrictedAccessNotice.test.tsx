import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { RestrictedAccessNotice } from './RestrictedAccessNotice'

describe('RestrictedAccessNotice', () => {
  // ── Happy path ─────────────────────────────────────────────────────────────

  it('renders the restriction message with the given resource name', () => {
    render(<RestrictedAccessNotice resource="contracts" />)
    expect(
      screen.getByText(/You have view-only access to this project's contracts\. Ask an owner or backend developer to make changes\./),
    ).toBeInTheDocument()
  })

  // ── Boundary edge case ─────────────────────────────────────────────────────

  it('interpolates a different resource name', () => {
    render(<RestrictedAccessNotice resource="variables" />)
    expect(screen.getByText(/this project's variables/)).toBeInTheDocument()
  })
})
