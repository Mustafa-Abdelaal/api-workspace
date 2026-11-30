import { useRef } from 'react'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { stopEffects } from '@/lib/sakuga'
import { usePowerUpEffect } from '@/lib/sakuga/usePowerUpEffect'
import { useThemeEffect } from '@/lib/sakuga/useThemeEffect'
import { useUIStore } from '@/lib/store'
import { cn } from '@/lib/utils'

/**
 * The sparkles switch used on the standalone Profile and Admin page headers: one click turns
 * the effects off, or back on at the last level used (Subtle the first time).
 */
export function AnimeEffectsToggle() {
  const animeEffects = useUIStore((s) => s.animeLevel !== 'off')
  const setAnimeEffects = useUIStore((s) => s.setAnimeEffects)
  const prefersReducedMotion = usePrefersReducedMotion()
  const on = animeEffects && !prefersReducedMotion
  const buttonRef = useRef<HTMLButtonElement>(null)
  useThemeEffect(buttonRef)
  usePowerUpEffect(buttonRef)

  // The title only reaches mouse users; the same text is repeated in an sr-only span
  // pointed at by the button's aria-describedby so keyboard and screen-reader users get it
  // too. One wrapper always, its title switches with the reduced-motion state.
  const description = prefersReducedMotion
    ? 'Unavailable: your device is set to reduce motion.'
    : 'Anime effects (Beta): Sakuga-style hit effects on Send, Save and Workflow runs. Off by default.'

  return (
    <span title={description} className="flex">
      <span id="anime-effects-description" className="sr-only">{description}</span>
      <Button
        ref={buttonRef}
        variant="ghost"
        size="sm"
        className={cn(
          'h-6 w-6 p-0 flex items-center justify-center text-muted-foreground hover:text-foreground',
          on && 'text-foreground bg-accent',
        )}
        onClick={() => {
          const next = !animeEffects
          setAnimeEffects(next)
          if (!next) stopEffects()
        }}
        disabled={prefersReducedMotion}
        aria-label="Anime effects"
        aria-pressed={on}
        aria-describedby="anime-effects-description"
      >
        <Sparkles size={14} />
      </Button>
    </span>
  )
}
