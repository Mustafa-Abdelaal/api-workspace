import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SharinganTriggers } from './SharinganTriggers'
import { useSharingan } from '@/hooks/useSharingan'
import { getEyeState, setEyeStage } from '@/lib/sharingan'

/** The triggers wired to the shared eye state, the way the stage mounts them. */
function Stage({ motion = true }: { motion?: boolean }) {
  const eye = useSharingan()
  return <SharinganTriggers eyeOn={eye.on} stars={eye.stars} motion={motion} />
}

describe('SharinganTriggers', () => {
  beforeEach(() => {
    act(() => setEyeStage(true))
  })

  afterEach(() => {
    act(() => setEyeStage(false))
    delete (HTMLElement.prototype as { animate?: unknown }).animate
  })

  it('the crow wakes the eye and, clicked again, turns it off', async () => {
    const user = userEvent.setup()
    render(<Stage />)
    await user.click(screen.getByRole('button', { name: 'Crow' }))
    expect(getEyeState().on).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Crow' }))
    expect(getEyeState().on).toBe(false)
  })

  it('the crow flies into the portal when it wakes the eye (and only then)', async () => {
    const animate = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true, writable: true })
    const user = userEvent.setup()
    render(<Stage />)
    await user.click(screen.getByRole('button', { name: 'Crow' }))
    expect(animate).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Crow' }))
    expect(animate).toHaveBeenCalledTimes(1)
  })

  it('the crow does not fly with reduced motion, but still toggles the eye', async () => {
    const animate = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true, writable: true })
    const user = userEvent.setup()
    render(<Stage motion={false} />)
    await user.click(screen.getByRole('button', { name: 'Crow' }))
    expect(getEyeState().on).toBe(true)
    expect(animate).not.toHaveBeenCalled()
  })

  it("the crow's eye stays lit while the eye is on", async () => {
    const user = userEvent.setup()
    render(<Stage />)
    expect(screen.getByTestId('crow-eye')).toHaveAttribute('data-lit', 'false')
    await user.click(screen.getByRole('button', { name: 'Crow' }))
    expect(screen.getByTestId('crow-eye')).toHaveAttribute('data-lit', 'true')
  })

  it('each red star adds a circling red tomoe and the third wakes the eye', async () => {
    const user = userEvent.setup()
    render(<Stage />)
    const stars = screen.getAllByRole('button', { name: 'Red star' })
    expect(stars).toHaveLength(3)
    expect(screen.queryByTestId('red-tomoe')).not.toBeInTheDocument()
    await user.click(stars[0])
    expect(screen.getByTestId('red-tomoe').querySelectorAll('circle')).toHaveLength(1)
    await user.click(stars[1])
    expect(screen.getByTestId('red-tomoe').querySelectorAll('circle')).toHaveLength(2)
    expect(getEyeState().on).toBe(false)
    await user.click(stars[2])
    expect(getEyeState().on).toBe(true)
    expect(screen.queryByTestId('red-tomoe')).not.toBeInTheDocument()
  })

  it('a red star turns the eye off again', async () => {
    const user = userEvent.setup()
    render(<Stage />)
    await user.click(screen.getByRole('button', { name: 'Crow' }))
    await user.click(screen.getAllByRole('button', { name: 'Red star' })[0])
    expect(getEyeState().on).toBe(false)
  })
})
