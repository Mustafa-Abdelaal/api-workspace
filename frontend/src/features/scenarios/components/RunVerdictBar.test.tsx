import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { RunVerdictBar } from './RunVerdictBar'

describe('RunVerdictBar', () => {
  it('shows 1 of 7 failed and 1.4 s for those props', () => {
    render(
      <RunVerdictBar
        outcome="assertions_failed"
        additionalAssertionFailureCount={1}
        failed={1}
        total={7}
        durationMs={1400}
        onJump={() => {}}
      />,
    )
    expect(screen.getByText('1 of 7 failed')).toBeInTheDocument()
    expect(screen.getByText('1.4 s')).toBeInTheDocument()
  })

  it('shows no failed count and no First failure button when failed is 0', () => {
    render(
      <RunVerdictBar
        outcome="passed"
        failed={0}
        total={7}
        durationMs={1400}
        onJump={() => {}}
      />,
    )
    expect(screen.queryByText(/of 7 failed/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /First failure/ })).not.toBeInTheDocument()
  })

  it('calls onJump once when First failure is clicked', () => {
    const onJump = vi.fn()
    render(
      <RunVerdictBar
        outcome="assertions_failed"
        failed={1}
        total={7}
        durationMs={1400}
        onJump={onJump}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /First failure/ }))
    expect(onJump).toHaveBeenCalledTimes(1)
  })
})