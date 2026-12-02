import { useId, useState } from 'react'
import { Download, Play, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { InfoTip } from '@/components/InfoTip'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { playEffect } from '@/lib/sakuga'
import { playUndo } from '@/lib/sakuga/playUndo'
import { EFFECTS, levelRank, type EffectKind, type Frequency, type Level } from '@/lib/sakuga/registry'
import { EFFECT_LABELS } from '@/lib/sakuga/labels'
import { gainFor, hasSound, play, recipeName, setVolume, unlockSound } from '@/lib/sakuga/sound'
import { saveTextFile } from '@/lib/scenarioRunExport'
import {
  ANIME_LEVEL_LABELS,
  DEFAULT_ANIME_TUNE,
  SAKUGA_SETTINGS_FILE,
  buildSakugaSettings,
  withAllSounds,
  withEffectTune,
  withSoundTune,
  type AnimeLevel,
} from '@/lib/sakuga/setting'
import { useUIStore } from '@/lib/store'
import { cn } from '@/lib/utils'

const FREQUENCIES: readonly { id: Frequency; label: string; hint: string }[] = [
  { id: 'constant', label: 'Constant', hint: 'Plays many times a minute while you work.' },
  { id: 'often', label: 'Often', hint: 'Plays many times an hour.' },
  { id: 'rare', label: 'Rare', hint: 'Plays a few times a day.' },
]

/** The sync conflict effect has no caller until the app has a conflict state, so it has no row. */
const PARKED: ReadonlySet<string> = new Set(['sync-conflict'])

const ROWS = (Object.keys(EFFECTS) as EffectKind[]).filter((id) => !PARKED.has(id))
const SOUND_ROWS = ROWS.filter((id) => hasSound(id))

const STEP_COMBO_HINT = 'A counter inside one Workflow run, from Bold up. The effect arrives with a later update; your choice is saved now.'
const GREEN_STREAK_HINT = 'A badge for Workflow runs that fully pass in a row, from Bold up. The effect arrives with a later update; your choice is saved now.'

function rowsOf(ids: readonly EffectKind[], frequency: Frequency) {
  return ids.filter((id) => EFFECTS[id].frequency === frequency)
}

/** Plays one sound now for the Play button, even while Sound is off or the sound is unticked. */
function audition(id: EffectKind) {
  const { animeVolume, animeLevel } = useUIStore.getState()
  const world = document.documentElement.classList.contains('dark') ? 'duelist' : 'wanderer'
  unlockSound()
  setVolume(animeVolume)
  play(id, world, gainFor(id, animeLevel, 3), id === 'response-slam' ? { status: 200 } : undefined)
}

const REDUCED_MOTION_HINT = 'Unavailable: your device is set to reduce motion.'
const SOUND_OFF_HINT = 'Your picks are kept; turn Sound on above to hear them.'

/** The level an effect's Play preview uses: the user's level, or the effect's own minimum when theirs is lower (or Off). */
function previewLevel(id: EffectKind, current: AnimeLevel): Level {
  const { minLevel } = EFFECTS[id]
  return current !== 'off' && levelRank(current) >= levelRank(minLevel) ? current : minLevel
}

function Chip({ text, hint }: { text: string; hint: string }) {
  return (
    <span
      title={hint}
      className="shrink-0 rounded border border-border/60 px-1 text-[10px] leading-4 text-muted-foreground"
    >
      {text}
      <span className="sr-only">: {hint}</span>
    </span>
  )
}

function GroupHeader({ label, hint, count }: { label: string; hint: string; count: number }) {
  return (
    <div className="flex items-center gap-1 pt-2 text-[10px] uppercase tracking-wide text-muted-foreground">
      <span>
        {label} ({count})
      </span>
      <InfoTip label={label.toLowerCase()}>{hint}</InfoTip>
    </div>
  )
}

/**
 * The Profile page's "Tune it" panel: which effects play and how strongly, which sounds play (with
 * a Play button to hear one), and the two Workflow counters. Every choice is stored in
 * `animeTune`; nothing here changes the level or the Sound switch. Loaded only when the section
 * is opened, so the Profile page does not carry the sound code for everyone.
 */
export function AnimeEffectsTunePanel() {
  const tune = useUIStore((s) => s.animeTune)
  const setTune = useUIStore((s) => s.setAnimeTune)
  const animeLevel = useUIStore((s) => s.animeLevel)
  const animeSound = useUIStore((s) => s.animeSound)
  const prefersReducedMotion = usePrefersReducedMotion()
  const [filter, setFilter] = useState('')
  const idBase = useId()
  const query = filter.trim().toLowerCase()
  const shownRows = (ids: readonly EffectKind[]) => (query ? ids.filter((id) => EFFECT_LABELS[id].toLowerCase().includes(query)) : ids)

  const shownSoundRows = shownRows(SOUND_ROWS)
  const nothingShown = query !== '' && shownSoundRows.length === 0 && shownRows(ROWS).length === 0

  const exportSettings = () => {
    const { animeLevel: level, animeSound: soundOn, animeVolume } = useUIStore.getState()
    const settings = buildSakugaSettings({
      level,
      soundOn,
      volume: animeVolume,
      tune,
      effects: ROWS.map((id) => ({
        id,
        group: EFFECTS[id].minLevel === 'subtle' ? 'current' : 'new',
        frequency: EFFECTS[id].frequency,
        effectDefault: EFFECTS[id].effectDefault,
      })),
      sounds: SOUND_ROWS.map((id) => ({ id, recipe: recipeName(id) ?? '', soundDefault: EFFECTS[id].soundDefault })),
    })
    saveTextFile(SAKUGA_SETTINGS_FILE, JSON.stringify(settings, null, 2), 'application/json')
  }

  const reset = () => {
    const before = tune
    setTune(DEFAULT_ANIME_TUNE)
    toast.success('Tune it reset', {
      action: {
        label: 'Undo',
        onClick: (event) => {
          playUndo(event)
          setTune(before)
        },
      },
    })
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-1.5">
          <Checkbox
            checked={tune.stepCombo}
            onCheckedChange={(on) => setTune({ ...tune, stepCombo: on === true })}
            aria-labelledby={`${idBase}-combo`}
          />
          <span
            id={`${idBase}-combo`}
            className="cursor-pointer text-xs"
            onClick={() => setTune({ ...tune, stepCombo: !tune.stepCombo })}
          >
            Step combo
          </span>
          <InfoTip label="step combo">{STEP_COMBO_HINT}</InfoTip>
        </div>
        <div className="flex items-center gap-1.5">
          <Checkbox
            checked={tune.greenStreak}
            onCheckedChange={(on) => setTune({ ...tune, greenStreak: on === true })}
            aria-labelledby={`${idBase}-streak`}
          />
          <span
            id={`${idBase}-streak`}
            className="cursor-pointer text-xs"
            onClick={() => setTune({ ...tune, greenStreak: !tune.greenStreak })}
          >
            Green streak
          </span>
          <InfoTip label="green streak">{GREEN_STREAK_HINT}</InfoTip>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <Button type="button" variant="outline" size="xs" onClick={exportSettings}>
            <Download aria-hidden="true" />
            Export settings
          </Button>
          <Button type="button" variant="outline" size="xs" onClick={reset}>
            <RotateCcw aria-hidden="true" />
            Reset
          </Button>
        </div>
      </div>

      <Input
        type="search"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filter"
        aria-label="Filter by name"
        className="h-7 text-xs"
      />

      {nothingShown && <p className="text-xs text-muted-foreground">No matches</p>}

      {!nothingShown && (
      <section aria-label="Sounds" className="space-y-0.5">
        <div className="flex items-center gap-1.5">
          <h3 className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Sounds</h3>
          {!animeSound && <Chip text="Sound off" hint={SOUND_OFF_HINT} />}
          <div className="ml-auto flex items-center gap-1">
            <Button type="button" variant="ghost" size="xs" onClick={() => setTune(withAllSounds(tune, shownSoundRows, true))}>
              All on
            </Button>
            <Button type="button" variant="ghost" size="xs" onClick={() => setTune(withAllSounds(tune, shownSoundRows, false))}>
              All off
            </Button>
            <Button type="button" variant="ghost" size="xs" onClick={() => setTune(withAllSounds(tune, shownSoundRows, null))}>
              Defaults
            </Button>
          </div>
        </div>
        {FREQUENCIES.map(({ id: frequency, label, hint }) => {
          const ids = shownRows(rowsOf(SOUND_ROWS, frequency))
          if (ids.length === 0) return null
          return (
            <div key={frequency}>
              <GroupHeader label={label} hint={hint} count={ids.length} />
              {ids.map((id) => {
                const name = EFFECT_LABELS[id]
                const on = tune.sounds[id] ?? EFFECTS[id].soundDefault
                return (
                  <div key={id} data-testid={`sound-row-${id}`} className="flex h-7 items-center gap-2">
                    <Checkbox
                      checked={on}
                      onCheckedChange={(next) => setTune(withSoundTune(tune, id, next === true))}
                      aria-label={`${name} sound`}
                    />
                    <span
                      title={name}
                      className="min-w-0 flex-1 cursor-pointer truncate text-xs"
                      onClick={() => setTune(withSoundTune(tune, id, !on))}
                    >
                      {name}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Play ${name} sound`}
                      onClick={() => audition(id)}
                    >
                      <Play aria-hidden="true" />
                    </Button>
                  </div>
                )
              })}
            </div>
          )
        })}
      </section>
      )}

      {!nothingShown && (
      <section aria-label="Effects" className="space-y-0.5">
        <h3 className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Effects</h3>
        {FREQUENCIES.map(({ id: frequency, label, hint }) => {
          const ids = shownRows(rowsOf(ROWS, frequency))
          if (ids.length === 0) return null
          return (
            <div key={frequency}>
              <GroupHeader label={label} hint={hint} count={ids.length} />
              {ids.map((id) => {
                const labelId = `${idBase}-effect-${id}`
                const name = EFFECT_LABELS[id]
                const { minLevel } = EFFECTS[id]
                const tuned = tune.effects[id]
                const on = tuned?.on ?? EFFECTS[id].effectDefault
                const percent = Math.round((tuned?.strength ?? 1) * 100)
                return (
                  <div
                    key={id}
                    data-testid={`effect-row-${id}`}
                    className={cn('flex h-7 items-center gap-2', !on && 'opacity-60')}
                  >
                    <Checkbox
                      checked={on}
                      onCheckedChange={(next) => setTune(withEffectTune(tune, id, { on: next === true }))}
                      aria-labelledby={labelId}
                    />
                    <span
                      id={labelId}
                      title={name}
                      className="min-w-0 flex-1 cursor-pointer truncate text-xs"
                      onClick={() => setTune(withEffectTune(tune, id, { on: !on }))}
                    >
                      {name}
                    </span>
                    {levelRank(animeLevel) < levelRank(minLevel) && (
                      <Chip
                        text={`${ANIME_LEVEL_LABELS[minLevel]}+`}
                        hint={`Plays from ${ANIME_LEVEL_LABELS[minLevel]} up; you're on ${ANIME_LEVEL_LABELS[animeLevel]}.`}
                      />
                    )}
                    <input
                      type="range"
                      min={0}
                      max={150}
                      step={5}
                      value={percent}
                      disabled={!on}
                      aria-label={`${name} strength`}
                      aria-valuetext={`${percent} percent`}
                      onChange={(e) => setTune(withEffectTune(tune, id, { strength: Number(e.target.value) / 100 }))}
                      className="h-1.5 w-20 shrink-0 accent-primary disabled:opacity-50"
                    />
                    <span className="w-9 shrink-0 text-right font-mono text-[11px] text-muted-foreground">{percent}%</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Preview ${name}`}
                      title={prefersReducedMotion ? REDUCED_MOTION_HINT : undefined}
                      disabled={prefersReducedMotion}
                      onClick={(event) =>
                        void playEffect(event.currentTarget, id, { force: true, level: previewLevel(id, animeLevel) })
                      }
                    >
                      <Play aria-hidden="true" />
                    </Button>
                  </div>
                )
              })}
            </div>
          )
        })}
      </section>
      )}
    </div>
  )
}

export default AnimeEffectsTunePanel
