import { useEffect, useRef, useState, type AnimationEvent, type PointerEvent, type Ref } from 'react'
import { cn } from '@/lib/utils'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useWandererHour } from '@/hooks/useWandererHour'
import { discPositionAtHour } from '@/lib/wandererClock'

interface BrandDiscProps {
  /** The app's current theme — Duelist (dark) or Wanderer (light). */
  theme: 'dark' | 'light'
  onToggleTheme: () => void
  /** The button itself: the stage reads its box for the success light and the theme circle. */
  ref?: Ref<HTMLButtonElement>
  /** A sign-in request is running: the face pulses slowly, by scale only. */
  signingIn?: boolean
  /** Failed sign-in attempts so far; each new one dims the disc for about 1.5s. */
  failedAttempts?: number
  /** Holding the disc this long calls it (the Sharingan's hold trigger); a shorter press does nothing extra. */
  onHold?: () => void
  /** The Sharingan is on: the portal's face has grown into the eye and is gone. */
  eyeOn?: boolean
}

const HOLD_MS = 1300

/**
 * The disc (ADR-023 §3.2) — one element with two jobs: the app's brand mark, and the
 * dark/light theme toggle. Duelist state is a fixed sci-fi portal (never lunar — reverted
 * after explicit feedback, ADR-023 §5). Wanderer drifts a real sun/moon arc driven by the
 * local clock, independent of which theme is active — only visible while Wanderer (light) is
 * selected, since Duelist's portal doesn't move. It also reacts to signing in (ADR-023 §3.7):
 * a scale-only pulse while the request runs and an opacity dim after a failed attempt.
 */
export function BrandDisc({ theme, onToggleTheme, ref, signingIn = false, failedAttempts = 0, onHold, eyeOn = false }: BrandDiscProps) {
  const prefersReducedMotion = usePrefersReducedMotion()
  const hour = useWandererHour()
  // The attempt whose dim has finished; a newer attempt dims until its animation ends.
  const [dimmedThrough, setDimmedThrough] = useState(0)

  const isDuelist = theme === 'dark'
  const { xPercent, yPercent, isSun } = discPositionAtHour(hour)
  const dimmed = failedAttempts > dimmedThrough

  // Holding: a red ring fills; at HOLD_MS `onHold` fires and the click that follows the release is swallowed.
  const [holding, setHolding] = useState(false)
  const holdTimer = useRef<number | undefined>(undefined)
  const held = useRef(false)
  useEffect(() => () => window.clearTimeout(holdTimer.current), [])

  function startHold(e: PointerEvent<HTMLButtonElement>) {
    held.current = false
    if (!onHold || e.button > 0) return
    window.clearTimeout(holdTimer.current)
    setHolding(true)
    holdTimer.current = window.setTimeout(() => {
      held.current = true
      setHolding(false)
      onHold()
    }, HOLD_MS)
  }

  function endHold() {
    window.clearTimeout(holdTimer.current)
    setHolding(false)
  }

  // Released off the disc: no click follows, so the swallow flag must not outlive this press.
  function leaveDisc() {
    endHold()
    held.current = false
  }

  function handleClick() {
    if (held.current) {
      held.current = false
      return
    }
    onToggleTheme()
  }

  function handleAnimationEnd(e: AnimationEvent<HTMLButtonElement>) {
    if (e.target === e.currentTarget && e.animationName.startsWith('disc-dim')) setDimmedThrough(failedAttempts)
  }

  return (
    <button
      ref={ref}
      type="button"
      onClick={handleClick}
      onPointerDown={startHold}
      onPointerUp={endHold}
      onPointerLeave={leaveDisc}
      onPointerCancel={leaveDisc}
      onAnimationEnd={handleAnimationEnd}
      aria-label="Toggle theme"
      data-testid="brand-disc"
      className={cn(
        'absolute z-[8] h-[118px] w-[118px] cursor-pointer rounded-full border-none bg-transparent p-0 outline-none',
        'focus-visible:ring-2 focus-visible:ring-ring',
        isDuelist && 'left-1/2 top-[46px] -translate-x-1/2',
        // Alternated per attempt so a failure during a running dim restarts it (see card-shake-again).
        dimmed && (failedAttempts % 2 ? 'animate-[disc-dim_1.5s_ease-in-out]' : 'animate-[disc-dim-again_1.5s_ease-in-out]'),
      )}
      style={!isDuelist ? { left: `${xPercent}%`, top: `${yPercent}%`, transform: 'translateX(-50%)' } : undefined}
    >
      <span
        aria-hidden
        data-testid="disc-ring"
        className={cn(
          'pointer-events-none absolute -inset-3.5 rounded-full border border-dashed border-white/20',
          !prefersReducedMotion && 'animate-[spin-slow_24s_linear_infinite] transition-opacity duration-500 ease-in-out',
          eyeOn && 'opacity-0',
        )}
      />
      {holding && (
        <svg
          aria-hidden
          data-testid="disc-hold-ring"
          viewBox="-60 -60 120 120"
          className="pointer-events-none absolute -inset-2.5 h-[138px] w-[138px] -rotate-90"
        >
          <circle
            r="56"
            fill="none"
            stroke="#E8252B"
            strokeWidth="3"
            strokeLinecap="round"
            pathLength="1"
            strokeDasharray="1"
            className={cn(!prefersReducedMotion && 'animate-[disc-hold_1.3s_linear_forwards]')}
          />
        </svg>
      )}
      <span
        aria-hidden
        data-testid="disc-face"
        className={cn(
          'pointer-events-none absolute inset-0',
          !prefersReducedMotion && 'transition-[transform,opacity] duration-500 ease-in-out',
          eyeOn && 'scale-[.2] opacity-0',
          signingIn && !eyeOn && !prefersReducedMotion && 'animate-[disc-pulse_1.6s_ease-in-out_infinite]',
        )}
      >
        {isDuelist ? (
          <span
            data-testid="disc-face-portal"
            className="absolute inset-0 rounded-full [background:radial-gradient(circle_at_36%_34%,rgba(185,243,255,.9),rgba(10,17,48,.97)_46%)] shadow-[0_0_0_2px_rgba(99,230,255,.55),0_0_46px_8px_rgba(99,230,255,.5)] before:absolute before:-inset-[7px] before:rounded-full before:border before:border-[rgba(99,230,255,.32)] before:content-['']"
          />
        ) : isSun ? (
          <span
            data-testid="disc-face-sun"
            className="absolute inset-0 rounded-full [background:radial-gradient(circle_at_45%_38%,#FFD27A,#F4A93B_65%,transparent_100%)] shadow-[0_0_60px_12px_rgba(244,169,59,.5)]"
          />
        ) : (
          <span
            data-testid="disc-face-moon"
            className="absolute inset-0 rounded-full [background:radial-gradient(circle_at_30%_62%,rgba(70,80,100,.4)_0_6%,transparent_7%),radial-gradient(circle_at_55%_30%,rgba(70,80,100,.35)_0_5%,transparent_6%),radial-gradient(circle_at_68%_60%,rgba(70,80,100,.32)_0_8%,transparent_9%),radial-gradient(circle_at_40%_78%,rgba(70,80,100,.3)_0_4%,transparent_5%),radial-gradient(circle_at_42%_45%,#EDF1F7_0%,#C7D2E2_40%,#8E99B2_75%,#4E5670_100%)] shadow-[0_0_24px_6px_rgba(200,210,225,.4)] after:absolute after:inset-0 after:rounded-full after:[background:radial-gradient(circle_at_80%_42%,rgba(4,6,13,0)_0%,rgba(4,6,13,.5)_55%,rgba(4,6,13,.82)_100%)] after:content-['']"
          />
        )}
      </span>
    </button>
  )
}
