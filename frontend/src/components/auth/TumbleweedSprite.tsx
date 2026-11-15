import { useLayoutEffect, useRef } from 'react'
import { DUNES, duneTop } from '@/lib/loginDunes'
import type { Tumbleweed } from '@/lib/tumbleweeds'

/** How long a still tumbleweed (reduced motion) rests on the dune before it goes, in ms. */
const RESTING_MS = 5000
const PATH_STEPS = 24
const BOUNCE_STEPS = 60

/** The height of a tumbleweed's bottom above the stage's bottom at x px: on the sand, sunk in a little. */
function groundAt(weed: Tumbleweed, x: number, width: number): number {
  const fraction = Math.max(0, Math.min(1, (x + weed.size / 2) / width))
  return duneTop(DUNES[weed.dune], fraction) - weed.size * 0.12
}

/**
 * One tumbleweed (LOGIN-STAGE-MOTION slice e): it rolls left to right along its dune with the
 * wind, bouncing in hops that get lower, turning as far as its size rolls, and calls `onGone`
 * once it is off screen. Its path is computed from the dune and the stage width when it spawns,
 * so it runs on the Web Animations API. With `motion` off it rests still at a spot on the dune
 * and goes after `RESTING_MS`; without the Web Animations API it goes at once.
 */
export function TumbleweedSprite({ weed, motion, onGone }: { weed: Tumbleweed; motion: boolean; onGone: (id: number) => void }) {
  const trackRef = useRef<HTMLDivElement>(null)
  const bounceRef = useRef<HTMLDivElement>(null)
  const spinRef = useRef<SVGSVGElement>(null)

  // A layout effect: the first position is set before the browser paints, so it never flashes
  // in the corner.
  useLayoutEffect(() => {
    const track = trackRef.current
    const bounce = bounceRef.current
    const spin = spinRef.current
    if (!track || !bounce || !spin) return
    const width = track.parentElement?.clientWidth || window.innerWidth

    if (!motion) {
      const x = weed.restAt * width
      track.style.transform = `translate(${x.toFixed(1)}px, ${(-groundAt(weed, x, width)).toFixed(1)}px)`
      const timer = window.setTimeout(() => onGone(weed.id), RESTING_MS)
      return () => window.clearTimeout(timer)
    }
    if (typeof track.animate !== 'function') {
      onGone(weed.id)
      return
    }

    const start = -weed.size - 20
    const end = width + 20
    const path: Keyframe[] = Array.from({ length: PATH_STEPS + 1 }, (_, i) => {
      const x = start + ((end - start) * i) / PATH_STEPS
      return { transform: `translate(${x.toFixed(1)}px, ${(-groundAt(weed, x, width)).toFixed(1)}px)` }
    })
    const hops: Keyframe[] = Array.from({ length: BOUNCE_STEPS + 1 }, (_, i) => {
      const t = i / BOUNCE_STEPS
      const y = -Math.abs(Math.sin(t * Math.PI * weed.hops)) * weed.bounce * (1 - t * 0.55)
      return { transform: `translateY(${y.toFixed(1)}px)` }
    })
    const turns = (end - start) / (Math.PI * weed.size)
    const timing: KeyframeAnimationOptions = { duration: weed.duration, easing: 'linear', fill: 'forwards' }

    const travel = track.animate(path, timing)
    const hop = bounce.animate(hops, timing)
    const roll = spin.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${(turns * 360).toFixed(0)}deg)` }], timing)
    travel.onfinish = () => onGone(weed.id)
    return () => {
      travel.onfinish = null
      travel.cancel()
      hop.cancel()
      roll.cancel()
    }
  }, [weed, motion, onGone])

  return (
    <div ref={trackRef} data-scenery="tumbleweed" className="absolute bottom-0 left-0 z-[3]">
      <div ref={bounceRef}>
        <svg
          ref={spinRef}
          viewBox="0 0 100 100"
          width={weed.size}
          height={weed.size}
          fill="none"
          strokeLinecap="round"
          className="drop-shadow-[0_6px_4px_rgba(80,40,10,.25)]"
        >
          {weed.strands.map((strand) => (
            <path key={strand.d} d={strand.d} stroke={strand.colour} strokeWidth={strand.width} />
          ))}
        </svg>
      </div>
    </div>
  )
}
