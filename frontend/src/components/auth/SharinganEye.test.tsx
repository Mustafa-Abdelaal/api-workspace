import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { SharinganEye } from './SharinganEye'

/** jsdom has no AnimationEvent: set the name by hand and fire both event names React may listen for. */
function endAnimation(el: Element, animationName: string) {
  for (const type of ['animationend', 'webkitAnimationEnd']) {
    fireEvent(el, Object.assign(new Event(type, { bubbles: true }), { animationName }))
  }
}

describe('SharinganEye', () => {
  it('draws nothing while off', () => {
    render(<SharinganEye on={false} motion />)
    expect(screen.queryByTestId('sharingan-eye')).not.toBeInTheDocument()
    expect(screen.queryByTestId('sharingan-tint')).not.toBeInTheDocument()
  })

  it('draws three rings, nine tomoe, a round pupil and the red tint when on', () => {
    const { container } = render(<SharinganEye on motion />)
    expect(screen.getByTestId('sharingan-eye')).toBeInTheDocument()
    expect(screen.getByTestId('sharingan-tint')).toBeInTheDocument()
    const turning = screen.getByTestId('sharingan-turning')
    // The invisible bounding circle plus three rings; nine tomoe heads plus their tails.
    expect(turning.querySelectorAll('circle[stroke="#14090A"]')).toHaveLength(3)
    expect(turning.querySelectorAll('path')).toHaveLength(9)
    expect(container.querySelector('circle[r="13"]')).toBeInTheDocument()
  })

  it('puts the red colour blend over everything and the vignette under the card', () => {
    render(<SharinganEye on motion />)
    const tint = screen.getByTestId('sharingan-tint').className
    expect(tint).toContain('bg-[rgba(190,18,30,.28)]')
    expect(tint).toContain('z-[10]')
    expect(screen.getByTestId('sharingan-vignette').className).toContain('z-[3]')
  })

  it('turns about every 9s, grows from the portal and pulses once while signing in', () => {
    const { rerender } = render(<SharinganEye on motion />)
    expect(screen.getByTestId('sharingan-turning').getAttribute('class')).toContain('eye-turn_9s')
    expect(screen.getByTestId('sharingan-eye').className).toContain('eye-open')
    expect(screen.getByTestId('sharingan-eye').innerHTML).not.toContain('eye-pulse')
    rerender(<SharinganEye on motion pulsing />)
    expect(screen.getByTestId('sharingan-eye').innerHTML).toContain('eye-pulse')
  })

  it('blinks once with two lids while signing in and finishes after a fast failure', () => {
    const { rerender } = render(<SharinganEye on motion />)
    expect(screen.queryByTestId('sharingan-lids')).toBeNull()
    rerender(<SharinganEye on motion pulsing />)
    expect(screen.getByTestId('sharingan-lid-top').getAttribute('class')).toContain('eye-lid-top_0.9s')
    expect(screen.getByTestId('sharingan-lid-bottom').getAttribute('class')).toContain('eye-lid-bottom_0.9s')
    // A wrong password can come back before 0.9s: the lids keep closing instead of snapping open.
    rerender(<SharinganEye on motion />)
    expect(screen.getByTestId('sharingan-lids')).toBeInTheDocument()
    endAnimation(screen.getByTestId('sharingan-lid-top'), 'eye-lid-top')
    expect(screen.queryByTestId('sharingan-lids')).toBeNull()
  })

  it('restarts the blink when a second sign-in starts while the first is still running', () => {
    const { rerender } = render(<SharinganEye on motion />)
    rerender(<SharinganEye on motion pulsing />)
    const first = screen.getByTestId('sharingan-lids')
    rerender(<SharinganEye on motion />)
    expect(screen.getByTestId('sharingan-lids')).toBe(first)
    rerender(<SharinganEye on motion pulsing />)
    const second = screen.getByTestId('sharingan-lids')
    expect(second).not.toBe(first)
    expect(second.querySelector('[data-testid="sharingan-lid-top"]')?.getAttribute('class')).toContain('eye-lid-top_0.9s')
  })

  it('does not play a blink later when the eye was off during sign-in', () => {
    const { rerender } = render(<SharinganEye on={false} motion pulsing />)
    expect(screen.queryByTestId('sharingan-lids')).toBeNull()
    rerender(<SharinganEye on={false} motion />)
    rerender(<SharinganEye on motion />)
    expect(screen.queryByTestId('sharingan-lids')).toBeNull()
  })

  const pulseWrapper = () => screen.getByTestId('sharingan-eye').firstElementChild as HTMLElement

  it('finishes the pulse after a fast failure', () => {
    const { rerender } = render(<SharinganEye on motion />)
    rerender(<SharinganEye on motion pulsing />)
    rerender(<SharinganEye on motion />)
    expect(pulseWrapper().className).toContain('eye-pulse_0.9s')
    // animationend bubbles: a lid finishing must not end the pulse.
    endAnimation(screen.getByTestId('sharingan-lid-top'), 'eye-lid-top')
    expect(pulseWrapper().className).toContain('eye-pulse_0.9s')
    endAnimation(pulseWrapper(), 'eye-pulse')
    expect(pulseWrapper().className).not.toContain('eye-pulse')
  })

  it('restarts the pulse on a second sign-in', () => {
    const { rerender } = render(<SharinganEye on motion />)
    rerender(<SharinganEye on motion pulsing />)
    rerender(<SharinganEye on motion />)
    rerender(<SharinganEye on motion pulsing />)
    expect(pulseWrapper().className).toContain('eye-pulse-again_0.9s')
  })

  it('replays nothing after the eye was turned off mid-sign-in', () => {
    const { rerender } = render(<SharinganEye on motion />)
    rerender(<SharinganEye on motion pulsing />)
    rerender(<SharinganEye on={false} motion pulsing />)
    endAnimation(screen.getByTestId('sharingan-eye'), 'eye-close')
    rerender(<SharinganEye on motion pulsing />)
    expect(screen.queryByTestId('sharingan-lids')).toBeNull()
    expect(pulseWrapper().className).not.toContain('eye-pulse')
  })

  it('dives through the pupil with faster-turning rings', () => {
    render(<SharinganEye on motion diving />)
    expect(screen.getByTestId('sharingan-eye').className).toContain('eye-dive')
    expect(screen.getByTestId('sharingan-turning').getAttribute('class')).toContain('eye-turn_1.2s')
  })

  it('shrinks back into the portal when turned off, then leaves', () => {
    const { rerender } = render(<SharinganEye on motion />)
    rerender(<SharinganEye on={false} motion />)
    const eye = screen.getByTestId('sharingan-eye')
    expect(eye.className).toContain('eye-close')
    endAnimation(eye, 'eye-close')
    expect(screen.queryByTestId('sharingan-eye')).not.toBeInTheDocument()
  })

  it('with reduced motion nothing turns, grows, pulses or dives, and off is instant', () => {
    const { rerender } = render(<SharinganEye on motion={false} pulsing diving />)
    expect(screen.getByTestId('sharingan-eye').outerHTML).not.toContain('animate-')
    expect(screen.queryByTestId('sharingan-lids')).not.toBeInTheDocument()
    rerender(<SharinganEye on={false} motion={false} />)
    expect(screen.queryByTestId('sharingan-eye')).not.toBeInTheDocument()
  })
})
