import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useWandererHour } from '@/hooks/useWandererHour'
import { formatHourStamp } from '@/lib/wandererClock'
import { BoltDartIcon } from '@/components/auth/BoltDartIcon'
import { BrandDisc } from '@/components/auth/BrandDisc'
import { DuelistBackdrop } from '@/components/auth/DuelistBackdrop'
import { WandererBackdrop } from '@/components/auth/WandererBackdrop'

interface AuthLayoutProps {
  children: ReactNode
}

/**
 * The Duelist / Wanderer login stage (ADR-023 §3). A full-bleed animated backdrop with the
 * disc (brand mark + theme toggle, reusing the existing `useUIStore` theme action — no new
 * state), the Bolt-as-T wordmark, and a themed card shell wrapping `children` (the unchanged
 * login/register form content). Layering (z-index) and the wordmark's fixed position mirror
 * the reference artifact's own stacking order — the disc renders above the card, per the
 * artifact's actual CSS (`.brand-mark` z-index:8 vs `.form-card` z-index:6), which the ADR
 * guardrails name as canonical over the doc's prose when the two ever disagree.
 *
 * Only one backdrop is mounted at a time — the theme click hard-swaps it rather than
 * cross-fading both simultaneously, since running two canvases' worth of particles at once
 * for a page the user leaves within seconds isn't worth the cost (a deliberate simplification
 * from the reference artifact's always-both-mounted opacity cross-fade — this app's theme
 * toggle already swaps instantly everywhere else).
 */
export function AuthLayout({ children }: AuthLayoutProps) {
  const theme = useUIStore((s) => s.theme)
  const toggleTheme = useUIStore((s) => s.toggleTheme)
  const prefersReducedMotion = usePrefersReducedMotion()
  const hour = useWandererHour()
  const isDuelist = theme === 'dark'

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-background">
      {isDuelist ? <DuelistBackdrop /> : <WandererBackdrop />}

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
              'mx-[-2px] mb-[-6px] h-[42px] w-[26px] shrink-0',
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

      <BrandDisc theme={theme} onToggleTheme={toggleTheme} />

      <div
        className={cn(
          // Only the shell (shape/border/glow) carries the ADR-023 world treatment —
          // the form content inside keeps using the app's normal foreground/muted-foreground/
          // border tokens (unchanged), so LoginPage/RegisterPage's own markup, tests, and
          // shadcn Input/Label/Button primitives stay exactly as they are today.
          'absolute bottom-10 left-1/2 z-[6] w-[calc(100%-2rem)] max-w-[340px] -translate-x-1/2 p-[22px]',
          isDuelist
            ? 'border border-[var(--d-line)] bg-[var(--d-panel)] backdrop-blur-[3px] [clip-path:polygon(16px_0,100%_0,100%_calc(100%-16px),calc(100%-16px)_100%,0_100%,0_16px)]'
            : 'rounded-[10px] border border-[var(--w-line)] bg-[var(--w-panel)] shadow-[0_20px_50px_rgba(80,40,10,.28)]',
        )}
      >
        {children}
      </div>
    </div>
  )
}
