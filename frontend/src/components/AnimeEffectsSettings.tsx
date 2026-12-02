import { useId, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { LazyLoadBoundary } from '@/components/LazyLoadBoundary'
import { useRetryableLazy } from '@/hooks/useRetryableLazy'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { stopEffects } from '@/lib/sakuga'
import { ANIME_LEVELS, ANIME_LEVEL_LABELS } from '@/lib/sakuga/setting'
import { useUIStore } from '@/lib/store'
import { cn } from '@/lib/utils'

// The Tune it panel (and the sound code it lists) loads the first time the section opens.
const loadTunePanel = () =>
  import('@/components/AnimeEffectsTunePanel').then((m) => ({ default: m.AnimeEffectsTunePanel }))

const TUNE_HINT = 'Choose which effects and sounds play, and how strongly.'
const LEVEL_HINT = 'Sakuga-style hit effects on Send, Save and Workflow runs. Off by default; this browser remembers your pick.'
const SOUND_HINT = 'Plays even with reduced motion'

/**
 * The Profile page's Anime effects section: the level picker, the Sound switch and the volume,
 * and the collapsed Tune it panel.
 * Sound has its own switch and keeps working when the device is set to reduce motion; only the
 * level picker is disabled then.
 */
export function AnimeEffectsSettings() {
  const animeLevel = useUIStore((s) => s.animeLevel)
  const setAnimeLevel = useUIStore((s) => s.setAnimeLevel)
  const animeSound = useUIStore((s) => s.animeSound)
  const setAnimeSound = useUIStore((s) => s.setAnimeSound)
  const animeVolume = useUIStore((s) => s.animeVolume)
  const setAnimeVolume = useUIStore((s) => s.setAnimeVolume)
  const prefersReducedMotion = usePrefersReducedMotion()
  const levelGroup = useId()
  const tuneId = useId()
  const [tuneOpen, setTuneOpen] = useState(false)
  const [TunePanel, retryTunePanel] = useRetryableLazy(loadTunePanel)

  return (
    <section className="rounded-lg border border-border bg-muted/10 p-4" aria-labelledby="anime-effects-heading">
      <h2
        id="anime-effects-heading"
        className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-3"
      >
        Anime effects
      </h2>
      <div className="space-y-3">
        {prefersReducedMotion && (
          <p id="anime-effects-level-help" className="text-xs text-muted-foreground">
            Unavailable: your device is set to reduce motion.
          </p>
        )}
        <span id="anime-effects-level-hint" className="sr-only">
          {LEVEL_HINT}
        </span>
        <div
          role="radiogroup"
          aria-label="Anime effects level"
          aria-describedby={prefersReducedMotion ? 'anime-effects-level-help' : 'anime-effects-level-hint'}
          title={LEVEL_HINT}
          className="flex flex-wrap gap-1.5"
        >
          {ANIME_LEVELS.map((level) => (
            <label
              key={level}
              className={cn(
                'inline-flex h-7 cursor-pointer items-center rounded-md border border-border px-2.5 text-xs text-muted-foreground transition-colors',
                'hover:text-foreground has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring',
                prefersReducedMotion && 'cursor-not-allowed opacity-50',
                animeLevel === level && 'border-primary bg-accent text-foreground',
              )}
            >
              <input
                type="radio"
                name={levelGroup}
                value={level}
                checked={animeLevel === level}
                disabled={prefersReducedMotion}
                className="sr-only"
                onChange={() => {
                  setAnimeLevel(level)
                  if (level === 'off') stopEffects()
                }}
              />
              {ANIME_LEVEL_LABELS[level]}
            </label>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            checked={animeSound}
            onCheckedChange={(on) => setAnimeSound(on === true)}
            aria-labelledby="anime-sound-label"
            aria-describedby="anime-sound-hint"
          />
          <Label
            id="anime-sound-label"
            className="text-xs cursor-pointer"
            title={SOUND_HINT}
            onClick={() => setAnimeSound(!animeSound)}
          >
            Sound
          </Label>
          <span id="anime-sound-hint" className="sr-only">
            {SOUND_HINT}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="anime-sound-volume" className="text-xs text-muted-foreground">
            Volume
          </Label>
          <input
            id="anime-sound-volume"
            type="range"
            min={0}
            max={100}
            step={5}
            value={animeVolume}
            disabled={!animeSound}
            onChange={(e) => setAnimeVolume(Number(e.target.value))}
            aria-valuetext={`${animeVolume} percent`}
            className="h-1.5 w-40 accent-primary disabled:opacity-50"
          />
          <span className="w-9 text-right text-[11px] font-mono text-muted-foreground">{animeVolume}%</span>
        </div>
        <div className="border-t border-border/50 pt-2">
          <button
            type="button"
            aria-expanded={tuneOpen}
            aria-controls={tuneId}
            title={TUNE_HINT}
            onClick={() => setTuneOpen((open) => !open)}
            className="inline-flex h-6 items-center gap-1 rounded-md px-1 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {tuneOpen ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
            Tune it
          </button>
          <div id={tuneId} hidden={!tuneOpen} className="mt-2">
            {tuneOpen && (
              <LazyLoadBoundary label="Tune it" onRetry={retryTunePanel}>
                <TunePanel />
              </LazyLoadBoundary>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
