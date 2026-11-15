import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { TumbleweedSprite } from './TumbleweedSprite'
import { makeTumbleweed } from '@/lib/tumbleweeds'

function stubAnimate() {
  const animations: { keyframes: Keyframe[]; animation: Animation }[] = []
  const animate = vi.fn(function (keyframes: Keyframe[]) {
    const animation = { onfinish: null, cancel: vi.fn() } as unknown as Animation
    animations.push({ keyframes, animation })
    return animation
  })
  Element.prototype.animate = animate as unknown as typeof Element.prototype.animate
  return animations
}

describe('TumbleweedSprite', () => {
  const original = Element.prototype.animate

  afterEach(() => {
    Element.prototype.animate = original
    vi.useRealTimers()
  })

  it('draws a bramble ball of twigs at its size', () => {
    stubAnimate()
    const weed = makeTumbleweed()
    const { container } = render(<TumbleweedSprite weed={weed} motion onGone={() => {}} />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('width', String(weed.size))
    expect(svg.querySelectorAll('path')).toHaveLength(32)
  })

  it('rolls in from past the left edge to past the right one, bouncing and turning, then goes', () => {
    const animations = stubAnimate()
    const onGone = vi.fn()
    const weed = makeTumbleweed()
    render(<TumbleweedSprite weed={weed} motion onGone={onGone} />)
    expect(animations).toHaveLength(3) // travel, hops, roll
    const travel = animations[0]
    const xs = travel.keyframes.map((frame) => Number(/translate\((-?[\d.]+)px/.exec(String(frame.transform))![1]))
    expect(xs[0]).toBeLessThanOrEqual(-weed.size)
    expect(xs[xs.length - 1]).toBeGreaterThan(xs[0])
    expect(String(animations[2].keyframes[1].transform)).toMatch(/^rotate\(\d+deg\)$/)

    travel.animation.onfinish?.call(travel.animation, new Event('finish') as AnimationPlaybackEvent)
    expect(onGone).toHaveBeenCalledWith(weed.id)
  })

  it('cancels its animations on unmount', () => {
    const animations = stubAnimate()
    const { unmount } = render(<TumbleweedSprite weed={makeTumbleweed()} motion onGone={() => {}} />)
    unmount()
    for (const { animation } of animations) expect(animation.cancel).toHaveBeenCalled()
  })

  it('with reduced motion rests still on the dune, then goes after five seconds', () => {
    vi.useFakeTimers()
    const animations = stubAnimate()
    const onGone = vi.fn()
    const weed = makeTumbleweed()
    const { container } = render(<TumbleweedSprite weed={weed} motion={false} onGone={onGone} />)
    expect(animations).toHaveLength(0)
    expect((container.firstChild as HTMLElement).style.transform).toMatch(/^translate\(/)
    vi.advanceTimersByTime(4999)
    expect(onGone).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onGone).toHaveBeenCalledWith(weed.id)
  })
})
