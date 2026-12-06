import { useEffect, useImperativeHandle, useRef, useState, type AnimationEvent, type ReactNode, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useWandererHour } from '@/hooks/useWandererHour'
import { formatHourStamp } from '@/lib/wandererClock'
import { coverWithLoginLight, fadeLoginLight, farthestCorner } from '@/lib/loginLight'
import { setEyeStage, toggleEye } from '@/lib/sharingan'
import { useSharingan } from '@/hooks/useSharingan'
import { useTypedWord } from '@/hooks/useTypedWord'
import { BoltDartIcon } from '@/components/auth/BoltDartIcon'
import { BrandDisc } from '@/components/auth/BrandDisc'
import { DuelistBackdrop } from '@/components/auth/DuelistBackdrop'
import { SharinganEye } from '@/components/auth/SharinganEye'
import { SharinganTriggers } from '@/components/auth/SharinganTriggers'
import { WandererBackdrop } from '@/components/auth/WandererBackdrop'

/** What the login page asks of the stage. */
export interface AuthStageHandle {
  /** Opens the disc's eyelid and swells its light over the screen; resolves once it is covered. */
  enter: () => Promise<void>
  /** The card the form sits in: where the sign-in anime effect plays. */
  card: () => HTMLElement | null
}

interface AuthLayoutProps {
  children: ReactNode
  ref?: Ref<AuthStageHandle>
  /** A sign-in request is running (the disc pulses). */
  signingIn?: boolean
  /** Failed sign-in attempts so far; each new one shakes the card and dims the disc. */
  failedAttempts?: number
}

const THEME_CIRCLE_MS = 700
const THEME_CIRCLE_CLASS = 'login-theme-circle'
/** The eye's one pulse when Sign in is pressed; the dive waits for it to finish (`eye-pulse`, 0.9s). */
const EYE_PULSE_MS = 900

/**
 * The Duelist / Wanderer login stage (ADR-023 §3). A full-bleed animated backdrop with the
 * disc (brand mark + theme toggle, reusing the existing `useUIStore` theme action — no new
 * state), the Bolt-as-T wordmark, and a themed card shell wrapping `children` (the unchanged
 * login/register form content). Layering (z-index) and the wordmark's fixed position mirror
 * the reference artifact's own stacking order — the disc renders above the card, per the
 * artifact's actual CSS (`.brand-mark` z-index:8 vs `.form-card` z-index:6), which the ADR
 * guardrails name as canonical over the doc's prose when the two ever disagree.
 *
 * Only one backdrop is mounted at a time. The theme click grows the new scene as a circle out
 * of the disc with the browser's View Transitions (the old frame is a still image meanwhile),
 * and swaps instantly where View Transitions or motion aren't available (ADR-023 §3.2).
 *
 * The stage reacts to signing in (ADR-023 §3.7): the card rises once on load, shakes on a
 * failed attempt, and `enter()` plays the success light that opens onto the workspace.
 */
export function AuthLayout({ children, ref, signingIn = false, failedAttempts = 0 }: AuthLayoutProps) {
  const theme = useUIStore((s) => s.theme)
  const toggleTheme = useUIStore((s) => s.toggleTheme)
  const prefersReducedMotion = usePrefersReducedMotion()
  const hour = useWandererHour()
  const isDuelist = theme === 'dark'
  const discRef = useRef<HTMLButtonElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const [warp, setWarp] = useState(false)
  // Sign-in accepted: the pulse stops so the eyelid opens on a still disc.
  const [entering, setEntering] = useState(false)
  // The attempt whose shake has finished; a newer attempt shakes until its animation ends.
  const [shookThrough, setShookThrough] = useState(0)
  const shaking = !prefersReducedMotion && failedAttempts > shookThrough

  // The Rinne Sharingan (Duelist only): on or off, shared with its triggers and the console hook.
  const eye = useSharingan()
  const eyeOn = isDuelist && eye.on
  const eyeRef = useRef<HTMLDivElement>(null)
  const [diving, setDiving] = useState(false)
  const signingInAt = useRef(0)
  const diveTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    setEyeStage(isDuelist)
    return () => setEyeStage(false)
  }, [isDuelist])
  useEffect(() => {
    if (signingIn) signingInAt.current = performance.now()
  }, [signingIn])
  useEffect(() => () => window.clearTimeout(diveTimer.current), [])
  useTypedWord('naruto', toggleEye)

  useImperativeHandle(
    ref,
    () => ({
      card: () => cardRef.current,
      enter: async () => {
        const disc = discRef.current
        if (!disc) return
        const world = isDuelist ? 'duelist' : 'wanderer'
        if (eyeOn && !prefersReducedMotion && eyeRef.current) {
          // The eye has been pulsing since Sign in was pressed; once that has finished, dive through the pupil.
          const left = EYE_PULSE_MS - (performance.now() - signingInAt.current)
          if (left > 0) await new Promise<void>((resolve) => (diveTimer.current = window.setTimeout(resolve, left)))
          const box = eyeRef.current?.getBoundingClientRect()
          if (box) {
            flushSync(() => {
              setEntering(true)
              setDiving(true)
            })
            await coverWithLoginLight({
              disc: disc.getBoundingClientRect(),
              world,
              reducedMotion: false,
              onSwell: () => setWarp(true),
              dive: { x: box.left + box.width / 2, y: box.top + box.height / 2, radius: box.width * 0.07 },
            })
            return
          }
        }
        flushSync(() => setEntering(true))
        await coverWithLoginLight({
          disc: disc.getBoundingClientRect(),
          world,
          reducedMotion: prefersReducedMotion,
          onSwell: () => setWarp(true),
        })
      },
    }),
    [isDuelist, prefersReducedMotion, eyeOn],
  )

  // The session is set and the route changes underneath the light: fade it onto the workspace.
  useEffect(() => fadeLoginLight, [])

  function switchTheme() {
    const disc = discRef.current
    if (prefersReducedMotion || !disc || typeof document.startViewTransition !== 'function') {
      toggleTheme()
      return
    }
    const box = disc.getBoundingClientRect()
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2
    const root = document.documentElement
    root.classList.add(THEME_CIRCLE_CLASS)
    const transition = document.startViewTransition(() => flushSync(toggleTheme))
    transition.ready
      .then(() =>
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${farthestCorner(x, y)}px at ${x}px ${y}px)`] },
          { duration: THEME_CIRCLE_MS, easing: 'cubic-bezier(.65,0,.35,1)', pseudoElement: '::view-transition-new(root)' },
        ),
      )
      .catch(() => undefined) // skipped transition: the theme has already switched
    void transition.finished.finally(() => root.classList.remove(THEME_CIRCLE_CLASS))
  }

  function handleCardAnimationEnd(e: AnimationEvent<HTMLDivElement>) {
    if (e.target === e.currentTarget && e.animationName.startsWith('card-shake')) setShookThrough(failedAttempts)
  }

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-background">
      {isDuelist ? <DuelistBackdrop warp={warp} /> : <WandererBackdrop />}

      {/* The Rinne Sharingan and the crow and red stars that wake it sit above the warp canvas
          and the scenery (z-[2]), under the card. Holding the disc and typing "naruto" are the
          other two triggers. */}
      {isDuelist && (
        <>
          <SharinganEye
            ref={eyeRef}
            on={eyeOn}
            motion={!prefersReducedMotion}
            pulsing={signingIn && !entering}
            diving={diving}
          />
          <SharinganTriggers eyeOn={eyeOn} stars={eye.stars} motion={!prefersReducedMotion} />
        </>
      )}

      <span
        className={cn(
          'absolute right-[18px] top-3.5 z-[7] font-login-hud text-[10px] tracking-[0.06em] text-white/55',
          isDuelist && 'opacity-35',
        )}
      >
        LOCAL {formatHourStamp(hour)}
      </span>

      {/* Wordmark — fixed position (does not roam with the disc); disc arc math is tuned to
          this same 46px stage-top anchor (ADR-023 §3.2, see wandererClock.ts). z-[9], above
          the disc (z-[8]) — Wanderer's arc apex (both solar noon and midnight) geometrically
          overlaps this fixed spot, and the wordmark must stay legible through that overlap
          rather than get visually swallowed by the sun/moon passing behind it (found live
          via the postboyClock debug hook at noon during ADR-023 verification). */}
      <div className="absolute left-1/2 top-[174px] z-[9] flex w-full -translate-x-1/2 flex-col items-center px-4 text-center">
        <span
          className={cn(
            'relative inline-flex items-end overflow-hidden font-login-display text-[30px] font-bold tracking-[0.01em]',
            isDuelist
              ? 'text-[var(--d-text)] [text-shadow:0_0_22px_rgba(99,230,255,.55)]'
              : 'text-[var(--w-text)]',
          )}
        >
          POS
          <BoltDartIcon
            className={cn(
              'mx-[-2px] mb-[2px] h-[42px] w-[26px] shrink-0',
              isDuelist
                ? 'text-[var(--d-cyan)] drop-shadow-[0_0_6px_rgba(99,230,255,.7)]'
                : 'text-[var(--w-accent)]',
            )}
          />
          BOY
          {isDuelist && !prefersReducedMotion && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-[-60%] w-[40%] animate-[wordmark-shine_5s_ease-in-out_infinite] [background:linear-gradient(115deg,transparent,rgba(255,255,255,.75),transparent)]"
            />
          )}
        </span>

        {isDuelist && <span aria-hidden className="mx-auto mt-1.5 block h-px w-10 bg-[var(--d-gold)]" />}

        <span
          className={cn(
            'mt-1 block',
            isDuelist
              ? 'font-login-hud text-[10px] uppercase tracking-[0.2em] text-[var(--d-gold)]'
              : 'font-login-body text-xs text-[var(--w-text-dim)]',
          )}
        >
          Contract-first API workspace
        </span>
      </div>

      <BrandDisc
        ref={discRef}
        theme={theme}
        onToggleTheme={switchTheme}
        signingIn={signingIn && !entering}
        failedAttempts={failedAttempts}
        onHold={isDuelist ? toggleEye : undefined}
        eyeOn={eyeOn}
      />

      {/* Positioner: placement plus the one-time load rise. Its classes never change after
          mount, so the rise can't re-run (in the mock it re-ran on a wrong password and read
          as the card glitching). The shake lives on the card inside it. */}
      <div
        className={cn(
          'absolute bottom-10 left-1/2 z-[6] w-[calc(100%-2rem)] max-w-[340px] -translate-x-1/2',
          !prefersReducedMotion && 'animate-[card-rise_0.5s_ease-out_backwards]',
        )}
      >
        <div
          ref={cardRef}
          data-testid="auth-card"
          onAnimationEnd={handleCardAnimationEnd}
          className={cn(
            // Only the shell (shape/border/glow) carries the ADR-023 world treatment —
            // the form content inside keeps using the app's normal foreground/muted-foreground/
            // border tokens (unchanged), so LoginPage/RegisterPage's own markup, tests, and
            // shadcn Input/Label/Button primitives stay exactly as they are today.
            'p-[22px] will-change-transform',
            isDuelist
              ? 'fx-lite-backdrop border border-[var(--d-line)] bg-[var(--d-panel)] backdrop-blur-[3px] [clip-path:polygon(16px_0,100%_0,100%_calc(100%-16px),calc(100%-16px)_100%,0_100%,0_16px)]'
              : 'rounded-[10px] border border-[var(--w-line)] bg-[var(--w-panel)] shadow-[0_20px_50px_rgba(80,40,10,.28)]',
            // Two identical keyframes, alternated per attempt, so a failure during a running
            // shake changes the animation name and restarts it instead of being swallowed.
            shaking &&
              (failedAttempts % 2
                ? 'animate-[card-shake_0.4s_cubic-bezier(0.36,0.07,0.19,0.97)_both]'
                : 'animate-[card-shake-again_0.4s_cubic-bezier(0.36,0.07,0.19,0.97)_both]'),
          )}
        >
          {children}
        </div>
      </div>
    </div>
  )
}
