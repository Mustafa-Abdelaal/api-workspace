import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ProgressAnnouncement } from './ProgressAnnouncement'
import { progressAnnouncement } from '@/lib/progressAnnouncement'

describe('progressAnnouncement', () => {
  it('says Importing with no lines', () => {
    expect(progressAnnouncement([])).toBe('Importing')
  })

  it('says Importing until the first bucket is reached', () => {
    expect(progressAnnouncement(['[3/120] Created endpoint "A"'])).toBe('Importing')
  })

  it('announces the bucketed count of total', () => {
    expect(progressAnnouncement(['[37/120] x'])).toBe('Importing: 36 of 120')
  })

  it('announces every step when the bucket is one', () => {
    expect(progressAnnouncement(['[1/8] x'])).toBe('Importing: 1 of 8')
  })

  it('announces at most ten times plus Importing across a 120-step import', () => {
    const results: string[] = []
    for (let done = 1; done <= 120; done++) {
      results.push(progressAnnouncement([`[${done}/120] x`]))
    }
    expect(new Set(results).size).toBeLessThanOrEqual(12)
  })
})

describe('ProgressAnnouncement', () => {
  it('renders the summary in a hidden status region', () => {
    render(<ProgressAnnouncement lines={['[37/120] x']} />)
    expect(screen.getByRole('status')).toHaveTextContent('Importing: 36 of 120')
    expect(screen.getByRole('status')).toHaveClass('sr-only')
  })

  it('keeps the same text when re-rendered with a line in the same bucket', () => {
    const { rerender } = render(<ProgressAnnouncement lines={['[36/120] x']} />)
    expect(screen.getByRole('status')).toHaveTextContent('Importing: 36 of 120')
    rerender(<ProgressAnnouncement lines={['[40/120] x']} />)
    expect(screen.getByRole('status')).toHaveTextContent('Importing: 36 of 120')
  })
})
