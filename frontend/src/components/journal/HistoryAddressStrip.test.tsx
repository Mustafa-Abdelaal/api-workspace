import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HistoryAddressStrip } from './HistoryAddressStrip'

const recorded = 'https://staging.example.com/v1/users?page=2&api_key=SECRET'

describe('HistoryAddressStrip', () => {
  it('shows nothing while the address is the recorded one', () => {
    const { container } = render(<HistoryAddressStrip recordedAddress={recorded} address="https://staging.example.com/v1/users?page=9" production={false} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the old address struck through and the new one, without any query string', () => {
    render(<HistoryAddressStrip recordedAddress={recorded} address="https://api.example.com/v1/users?page=2&api_key=SECRET" production />)
    expect(screen.getByText('https://staging.example.com/v1/users')).toHaveClass('line-through')
    expect(screen.getByText('https://api.example.com/v1/users')).toHaveClass('text-red-700')
    expect(screen.getByText('Send goes to https://api.example.com/v1/users, not https://staging.example.com/v1/users as recorded')).toHaveClass('sr-only')
    expect(document.body.textContent).not.toContain('SECRET')
  })

  it('warns, in a word, that an address has no host, with the way out for screen readers', () => {
    render(<HistoryAddressStrip recordedAddress={recorded} address="/v1/users" production={false} />)
    expect(screen.getByText('No host')).toBeInTheDocument()
    expect(screen.getByText(/starting with https:\/\//)).toHaveClass('sr-only')
  })

  it('shows nothing before the tab has a draft', () => {
    const { container } = render(<HistoryAddressStrip recordedAddress={recorded} address={null} production={false} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('marks an address Current environment kept, in amber with the reason on hover, even when it is the recorded one', () => {
    render(<HistoryAddressStrip recordedAddress="https://other.test/v1/users" address="https://other.test/v1/users" production={false} addressKept="not-an-environment" />)
    const mark = screen.getByTitle(/^Address kept: its host is not one of your environments/)
    expect(mark).toHaveTextContent('Address kept')
    expect(mark).toHaveClass('text-amber-800')
  })

  it('shows nothing for a kept note when no note is given', () => {
    const { container } = render(<HistoryAddressStrip recordedAddress="https://other.test/v1/users" address="https://other.test/v1/users" production={false} addressKept={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})
