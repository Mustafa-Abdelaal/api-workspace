import { useRef } from 'react'
import { cn } from '@/lib/utils'
import { clickRedStar, toggleEye } from '@/lib/sharingan'
import { Tomoe } from '@/components/auth/SharinganEye'

/** The portal's centre on the Duelist stage: the crow flies to it and the red tomoe circle it. */
const PORTAL_Y = 105

const STARS = [
  { left: '14%', top: '24%' },
  { left: '83%', top: '31%' },
  { left: '66%', top: '11%' },
]

interface SharinganTriggersProps {
  /** The eye is on: the crow's eye stays lit. */
  eyeOn: boolean
  /** Red stars clicked so far (0 to 2): that many red tomoe circle the portal. */
  stars: number
  motion: boolean
}

/**
 * Two of the four ways to wake the eye (LOGIN-STAGE-MOTION slice f, ADR-023 §3.10); holding the
 * portal lives on `BrandDisc` and typing "naruto" on `useTypedWord`. Itachi's crow perches on the
 * bottom-left HUD bracket: click it and it flies into the portal; its eye stays lit while the eye
 * is on. Three faint red stars sit in the sky: each click sets a red tomoe circling the portal,
 * and the third wakes the eye. Either one turns the eye off again.
 */
export function SharinganTriggers({ eyeOn, stars, motion }: SharinganTriggersProps) {
  const crowRef = useRef<HTMLButtonElement>(null)

  function handleCrow() {
    const crow = crowRef.current
    const waking = !eyeOn
    toggleEye()
    if (!waking || !motion || !crow || typeof crow.animate !== 'function') return
    const box = crow.getBoundingClientRect()
    const to = `translate(${window.innerWidth / 2 - (box.left + box.width / 2)}px, ${PORTAL_Y - (box.top + box.height / 2)}px) scale(.3)`
    // It flies into the portal, then perches again once the eye has grown out of it.
    crow.animate(
      [
        { transform: 'translate(0, 0) scale(1)', opacity: 1, offset: 0 },
        { transform: to, opacity: 0, offset: 0.5 },
        { transform: to, opacity: 0, offset: 0.8 },
        { transform: 'translate(0, 0) scale(1)', opacity: 0, offset: 0.81 },
        { transform: 'translate(0, 0) scale(1)', opacity: 1, offset: 1 },
      ],
      { duration: 2400, easing: 'ease-in-out' },
    )
  }

  return (
    <>
      <button
        ref={crowRef}
        type="button"
        aria-label="Crow"
        onClick={handleCrow}
        className="absolute bottom-[44px] left-[12px] z-[5] flex h-8 w-9 cursor-pointer items-end justify-center border-none bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <svg viewBox="0 0 36 32" aria-hidden className="h-full w-full">
          <path d="M3 22 C8 10 16 8 22 11 L33 8 L26 14 C27 22 20 28 12 27 L10 31 L9 26 C6 26 4 24 3 22 Z" fill="#05060F" stroke="rgba(99,230,255,.35)" strokeWidth=".8" />
          <circle
            data-testid="crow-eye"
            data-lit={eyeOn}
            cx="22"
            cy="12.5"
            r="1.7"
            fill={eyeOn ? '#FF2A2A' : '#7A1A1A'}
            className={cn(
              eyeOn && '[filter:drop-shadow(0_0_3px_#FF2A2A)]',
              !eyeOn && motion && 'animate-[crow-glint_7s_ease-in-out_infinite]',
            )}
          />
        </svg>
      </button>

      {STARS.map((star, i) => (
        <button
          key={i}
          type="button"
          aria-label="Red star"
          onClick={clickRedStar}
          className="absolute z-[5] flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center border-none bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={star}
        >
          <svg viewBox="-5 -5 10 10" aria-hidden className={cn('h-2.5 w-2.5 opacity-50', motion && 'animate-pulse')}>
            <path d="M0 -5 L1 -1 L5 0 L1 1 L0 5 L-1 1 L-5 0 L-1 -1 Z" fill="#FF4A4A" />
          </svg>
        </button>
      ))}

      {!eyeOn && stars > 0 && (
        <svg
          viewBox="-100 -100 200 200"
          aria-hidden
          data-testid="red-tomoe"
          className={cn(
            'pointer-events-none absolute left-1/2 z-[7] -ml-[100px] h-[200px] w-[200px]',
            motion && 'animate-[spin-slow_6s_linear_infinite]',
          )}
          style={{ top: PORTAL_Y - 100 }}
        >
          {Array.from({ length: stars }, (_, i) => (
            <Tomoe key={i} {...circlePlace(i)} size={7} fill="#E8252B" />
          ))}
        </svg>
      )}
    </>
  )
}

/** The i-th red tomoe's place on its circle round the portal, evenly spread over three. */
function circlePlace(i: number): { x: number; y: number; rotate: number } {
  const angle = i * 120 - 90
  const rad = (angle * Math.PI) / 180
  return { x: +(78 * Math.cos(rad)).toFixed(2), y: +(78 * Math.sin(rad)).toFixed(2), rotate: angle + 90 }
}
