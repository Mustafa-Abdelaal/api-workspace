import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { WandererFar, WandererMid, WandererNear, WandererSky } from './WandererScenery'

function Scene({ motion, isDay }: { motion: boolean; isDay: boolean }) {
  return (
    <>
      <WandererSky motion={motion} />
      <WandererFar motion={motion} />
      <WandererMid motion={motion} isDay={isDay} />
      <WandererNear motion={motion} isDay={isDay} />
    </>
  )
}

const scenery = (container: HTMLElement, name: string) => container.querySelectorAll(`[data-scenery="${name}"]`)

describe('WandererScenery', () => {
  it('stands the desert objects on the dunes', () => {
    const { container } = render(<Scene motion isDay />)
    for (const name of ['vultures', 'windmill', 'rider', 'telegraph', 'dust-devil', 'signpost', 'skull', 'campfire']) {
      expect(scenery(container, name), name).toHaveLength(1)
    }
    expect(scenery(container, 'saguaro')).toHaveLength(2)
    expect(container).toHaveTextContent('200 OK')
    expect(container).toHaveTextContent('404 mi')
    expect(container).toHaveTextContent('localhost:8000')
  })

  it('flowers the cacti by day and lights the campfire only at night', () => {
    const day = render(<Scene motion isDay />)
    expect(scenery(day.container, 'saguaro-flower')).toHaveLength(2)
    expect(scenery(day.container, 'campfire-glow')).toHaveLength(0)
    day.unmount()

    const night = render(<Scene motion isDay={false} />)
    expect(scenery(night.container, 'saguaro-flower')).toHaveLength(0)
    expect(scenery(night.container, 'campfire-glow')).toHaveLength(1)
  })

  it('with reduced motion: nothing roams and nothing loops', () => {
    const { container } = render(<Scene motion={false} isDay={false} />)
    expect(scenery(container, 'rider')).toHaveLength(0)
    expect(scenery(container, 'dust-devil')).toHaveLength(0)
    expect(scenery(container, 'telegraph-request')).toHaveLength(0)
    expect(container.querySelector('[class*="animate-"]')).toBeNull()
    // The still scene keeps its objects, the lit campfire included.
    expect(scenery(container, 'windmill')).toHaveLength(1)
    expect(scenery(container, 'campfire-glow')).toHaveLength(1)
  })
})
