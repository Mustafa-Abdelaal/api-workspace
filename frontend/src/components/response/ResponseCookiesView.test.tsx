import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ResponseCookiesView } from './ResponseCookiesView'
import { parseResponseCookies } from '@/lib/parseSetCookie'

describe('ResponseCookiesView', () => {
  it('shows a message when there are no cookies', () => {
    render(<ResponseCookiesView cookies={[]} />)
    expect(screen.getByText('No cookies set.')).toBeInTheDocument()
  })

  it('renders a row per cookie with its attributes and the value unmasked', () => {
    const cookies = parseResponseCookies({
      'Set-Cookie': 'sid=secret-token; Domain=example.com; Path=/; Secure; HttpOnly; SameSite=Strict\nprefs=dark',
    })
    render(<ResponseCookiesView cookies={cookies} />)
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toContain('SameSite')
    expect(screen.getByText('sid')).toBeInTheDocument()
    expect(screen.getByText('secret-token')).toBeInTheDocument()
    expect(screen.getByText('example.com')).toBeInTheDocument()
    expect(screen.getByText('Strict')).toBeInTheDocument()
    expect(screen.getByText('prefs')).toBeInTheDocument()
    expect(screen.getAllByText('Session')).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Copy cookie value' })).toHaveLength(2)
  })
})
