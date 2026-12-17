import { useState, type AnimationEvent, type Ref } from 'react'
import { cn } from '@/lib/utils'
import { EYE_RINGS, TOMOE_PATH, ringTomoe } from '@/lib/sharingan'

interface TomoeProps {
  x?: number
  y?: number
  rotate?: number
  size: number
  fill: string
}

/** One comma-shaped tomoe, drawn in code. */
export function Tomoe({ x = 0, y = 0, rotate = 0, size, fill }: TomoeProps) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate}) scale(${size})`} fill={fill}>
      <circle r="1" />
      <path d={TOMOE_PATH} />
    </g>
  )
}

// Dark seas, craters and grain: the moon the eye is drawn on.
const SEAS = [
  { cx: -38, cy: -30, rx: 34, ry: 22 },
  { cx: 44, cy: 18, rx: 28, ry: 36 },
  { cx: -20, cy: 52, rx: 30, ry: 16 },
]
const CRATERS = [
  { cx: 60, cy: -48, r: 9 },
  { cx: -66, cy: 24, r: 7 },
  { cx: 14, cy: -66, r: 6 },
  { cx: -4, cy: 70, r: 10 },
  { cx: 72, cy: 52, r: 5 },
]

interface SharinganEyeProps {
  on: boolean
  /** With reduced motion nothing turns, grows or dives: the eye is simply there or not. */
  motion: boolean
  /** A sign-in request is running. Its start sets off one pulse and one blink, which both finish on their own. */
  pulsing?: boolean
  /** Sign-in succeeded: the screen dives through the pupil. */
  diving?: boolean
  /** The eye's box, so the stage can find the pupil for the dive. */
  ref?: Ref<HTMLDivElement>
}

/**
 * The Rinne Sharingan on a red moon (LOGIN-STAGE-MOTION slice f, ADR-023 §3.10): a thick black
 * rim, three thin rings with three tomoe each (the middle ring turned 60°) and a round pupil.
 * The rings and tomoe turn together about every 9s; the moon stays still. It grows out of the
 * portal's place, turns the stage Tsukuyomi red (a red colour blend over everything and a dark vignette under the card) and
 * stays until turned off, then shrinks back. A sign-in request makes it pulse and blink once (two
 * lids close over it from its top and bottom edges and open again); both finish on their own
 * even when a failed request ends early. Inline SVG, so no image is downloaded.
 */
export function SharinganEye({ on, motion, pulsing = false, diving = false, ref }: SharinganEyeProps) {
  const [wasOn, setWasOn] = useState(on)
  const [closing, setClosing] = useState(false)
  const [blinking, setBlinking] = useState(false)
  const [beating, setBeating] = useState(false)
  const [blinkAttempt, setBlinkAttempt] = useState(0)
  const [wasPulsing, setWasPulsing] = useState(pulsing)
  if (on !== wasOn) {
    setWasOn(on)
    setClosing(!on && motion)
    // A pulse or blink cut off by turning the eye off never ended: don't replay it now.
    if (on) {
      setBeating(false)
      setBlinking(false)
    }
  }
  // A failed sign-in can end before the 0.9s pulse and blink finish: start them on the rising edge
  // and let their animationend finish them, rather than tying them to the request's duration.
  if (pulsing !== wasPulsing) {
    setWasPulsing(pulsing)
    if (pulsing && on) {
      setBeating(true)
      setBlinking(true)
      setBlinkAttempt((attempt) => attempt + 1)
    }
  }
  if (!on && !closing) return null

  function handleAnimationEnd(e: AnimationEvent<HTMLDivElement>) {
    if (e.target === e.currentTarget && e.animationName.startsWith('eye-close')) setClosing(false)
  }

  const ring = (index: number) => (motion ? { animationDelay: `${0.25 + index * 0.18}s` } : undefined)

  return (
    <>
      {/* The dark vignette sits under the card; the red colour blend covers everything, card and wordmark included. */}
      <div
        aria-hidden
        data-testid="sharingan-vignette"
        className={cn(
          'pointer-events-none absolute inset-0 z-[3] [box-shadow:inset_0_0_240px_90px_rgba(40,0,6,.75)]',
          motion && (closing ? 'animate-[eye-fade-out_0.5s_ease-in_forwards]' : 'animate-[eye-fade-in_0.7s_ease-out_both]'),
        )}
      />
      <div
        aria-hidden
        data-testid="sharingan-tint"
        className={cn(
          'pointer-events-none absolute inset-0 z-[10] bg-[rgba(190,18,30,.28)]',
          motion && (closing ? 'animate-[eye-fade-out_0.5s_ease-in_forwards]' : 'animate-[eye-fade-in_0.7s_ease-out_both]'),
        )}
      />
      <div
        ref={ref}
        aria-hidden
        data-testid="sharingan-eye"
        onAnimationEnd={handleAnimationEnd}
        className={cn(
          'pointer-events-none absolute inset-x-0 top-5 z-[4] mx-auto aspect-square w-[min(340px,90vw)]',
          motion &&
            (closing
              ? 'animate-[eye-close_0.5s_ease-in_forwards]'
              : diving
                ? 'animate-[eye-dive_1s_cubic-bezier(.55,0,.9,.4)_forwards]'
                : 'animate-[eye-open_0.7s_ease-out]'),
        )}
      >
        {/* Two identical keyframes taken in turns: a second attempt restarts the pulse without
            remounting the SVG, which would draw the rings again. */}
        <div
          className={cn(
            'h-full w-full',
            motion &&
              beating &&
              (blinkAttempt % 2 === 1
                ? 'animate-[eye-pulse_0.9s_ease-in-out]'
                : 'animate-[eye-pulse-again_0.9s_ease-in-out]'),
          )}
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget && e.animationName.startsWith('eye-pulse')) setBeating(false)
          }}
        >
          <svg viewBox="-100 -100 200 200" className="h-full w-full">
            <defs>
              <radialGradient id="sharingan-moon" cx="40%" cy="36%" r="75%">
                <stop offset="0%" stopColor="#E0302E" />
                <stop offset="55%" stopColor="#B3141C" />
                <stop offset="100%" stopColor="#6A0810" />
              </radialGradient>
              <clipPath id="sharingan-clip">
                <circle r="98" />
              </clipPath>
            </defs>
            <circle r="98" fill="url(#sharingan-moon)" />
            <g clipPath="url(#sharingan-clip)">
              {SEAS.map((sea, i) => (
                <ellipse key={i} {...sea} fill="rgba(58,0,8,.4)" />
              ))}
              {CRATERS.map((crater, i) => (
                <circle key={i} {...crater} fill="rgba(58,0,8,.22)" stroke="rgba(255,120,110,.25)" strokeWidth="1" />
              ))}
            </g>
            <g
              data-testid="sharingan-turning"
              className={cn(
                '[transform-box:fill-box] origin-center',
                motion && (diving ? 'animate-[eye-turn_1.2s_linear_infinite]' : 'animate-[eye-turn_9s_linear_infinite]'),
              )}
            >
              {/* Invisible, so the turning group's box is centred on the pupil. */}
              <circle r="100" fill="none" stroke="none" />
              {EYE_RINGS.map((eyeRing, i) => (
                <g key={eyeRing.r}>
                  <circle
                    r={eyeRing.r}
                    fill="none"
                    stroke="#14090A"
                    strokeWidth="1.4"
                    pathLength="1"
                    strokeDasharray="1"
                    className={cn(motion && 'animate-[eye-ring-draw_0.9s_ease-out_both]')}
                    style={ring(i)}
                  />
                  <g className={cn(motion && 'animate-[eye-fade-in_0.5s_ease-out_both]')} style={ring(i + 2)}>
                    {ringTomoe(eyeRing).map((spot, j) => (
                      <Tomoe key={j} {...spot} size={eyeRing.size} fill="#14090A" />
                    ))}
                  </g>
                </g>
              ))}
            </g>
            <circle r="13" fill="#050203" />
            {/* The blink beside the pulse: two lids close over the eye from its top and bottom edges,
                meet in the middle at 45% of the same 0.9s and open again. The group is keyed by attempt
                so a second press restarts it even if the first blink is still running. */}
            {motion && blinking && (
              <g
                key={blinkAttempt}
                clipPath="url(#sharingan-clip)"
                data-testid="sharingan-lids"
                onAnimationEnd={(e) => {
                  if (e.animationName.startsWith('eye-lid')) setBlinking(false)
                }}
              >
                <rect
                  data-testid="sharingan-lid-top"
                  x="-100"
                  y="-100"
                  width="200"
                  height="100"
                  fill="#14090A"
                  stroke="#050203"
                  strokeWidth="1.2"
                  className="[transform-box:fill-box] origin-top animate-[eye-lid-top_0.9s_ease-in-out]"
                />
                <rect
                  data-testid="sharingan-lid-bottom"
                  x="-100"
                  y="0"
                  width="200"
                  height="100"
                  fill="#14090A"
                  stroke="#050203"
                  strokeWidth="1.2"
                  className="[transform-box:fill-box] origin-bottom animate-[eye-lid-bottom_0.9s_ease-in-out]"
                />
              </g>
            )}
            <circle r="98" fill="none" stroke="#050203" strokeWidth="5" />
          </svg>
        </div>
      </div>
    </>
  )
}
