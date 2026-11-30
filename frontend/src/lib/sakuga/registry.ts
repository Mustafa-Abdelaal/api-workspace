/**
 * The effect registry's data: every effect id with its catalogue defaults (docs/plans/SAKUGA-FX-2.md
 * section 3.1) and the level multipliers (section 4.3). It is a plain table keyed by id, not a
 * plugin point. It is small and has no engine code, so `index.ts` reads it without loading the
 * lazy engine chunk; what an effect looks like (`kinds.ts`) and sounds like (`sound.ts`) loads
 * only when something plays.
 */

import type { AnimeLevel } from './setting'

/** An effect level that draws something (`off` draws nothing). */
export type Level = Exclude<AnimeLevel, 'off'>
export type Frequency = 'constant' | 'often' | 'rare'

/** What a caller can tell an effect about the moment it plays. */
export interface EffectOptions {
  /** tab-switch, subtab-switch, search-move, step-reorder: where the motion starts. */
  from?: Element | null
  /** step-combo, streak-up: the counter value. */
  n?: number
  /** response-slam: picks colour, weight and sound. */
  status?: number
  /** method-change, env-switch: the colour to flash. */
  colour?: string
  /** method-change, env-switch: the lettering at Go crazy. */
  name?: string
  /** env-switch: production gets the heavy red version. */
  prod?: boolean
  /** step-combo(-break): the step card. */
  step?: Element | null
  /** readiness-change. */
  dir?: 'up' | 'down'
  /** folder-toggle, menu-toggle. */
  open?: boolean
  /** sign-in: the title card only on the first sign-in of the session. */
  first?: boolean
}

/** What `playEffect` accepts beyond `EffectOptions`. */
export interface PlayOptions extends EffectOptions {
  /** The Tune panel's preview: skips the minimum level, the Tune choices and the rate limit. */
  force?: boolean
}

/** The lowest level each extra turns on at (`{ ring: 'bold' }` = "rings from Bold"). */
export interface BoostSpec {
  ring?: Level
  frame?: Level
  brackets?: Level
  speed?: Level
  flash?: Level
  shake?: Level
  letter?: Level
  art?: Level
  title?: Level
  freeze?: Level
}

export interface EffectSpec {
  minLevel: 'subtle' | 'bold'
  frequency: Frequency
  /** Ticked in Tune it before the user changes anything. */
  effectDefault: boolean
  /** Whether the sound is on when the user first turns Sound on. */
  soundDefault: boolean
  /** Visual rate limit in ms; never applies to sound. */
  minGap?: number
  /** Shake the target element (send-fail, run-fail). */
  shakeTarget?: boolean
  boost: BoostSpec
}

function row(
  minLevel: EffectSpec['minLevel'],
  frequency: Frequency,
  effectDefault: boolean,
  soundDefault: boolean,
  extra: Partial<EffectSpec> = {},
): EffectSpec {
  return { minLevel, frequency, effectDefault, soundDefault, boost: {}, ...extra }
}

/**
 * The nine `subtle` rows are the shipped effects. Per-level boost data is added with the slice
 * that lights each level up; `sync-conflict` is parked (no caller until a sync conflict exists).
 */
export const EFFECTS = {
  'send-ok': row('subtle', 'often', true, false),
  'send-fail': row('subtle', 'often', true, false, { shakeTarget: true }),
  save: row('subtle', 'often', true, false),
  'run-charge': row('subtle', 'often', true, false),
  'run-pass': row('subtle', 'rare', true, true),
  'run-fail': row('subtle', 'rare', true, true, { shakeTarget: true }),
  toast: row('subtle', 'often', true, false),
  tick: row('subtle', 'constant', true, false),
  theme: row('subtle', 'rare', true, true),
  'tab-switch': row('bold', 'often', true, false),
  'tab-open': row('bold', 'often', true, false),
  'tab-close': row('bold', 'often', true, false),
  'type-key': row('bold', 'constant', false, true),
  'type-enter': row('bold', 'often', true, true),
  'focus-ignite': row('bold', 'constant', false, false),
  'search-open': row('bold', 'often', true, false),
  'search-key': row('bold', 'constant', false, true),
  'search-results': row('bold', 'often', true, false),
  'search-move': row('bold', 'constant', false, false),
  'search-choose': row('bold', 'often', true, false),
  'folder-toggle': row('bold', 'often', true, false),
  'endpoint-select': row('bold', 'often', true, false),
  'tree-hover': row('bold', 'constant', false, true, { minGap: 140 }),
  'method-change': row('bold', 'often', true, false),
  'subtab-switch': row('bold', 'often', true, false),
  'send-hover': row('bold', 'often', false, false),
  'send-press': row('bold', 'often', true, false),
  'response-slam': row('bold', 'often', true, false),
  'response-glitch': row('bold', 'rare', true, true),
  'copy-pop': row('bold', 'often', true, false),
  'row-add': row('bold', 'often', true, false),
  'row-remove': row('bold', 'often', true, false),
  untick: row('bold', 'constant', true, false),
  'row-pickup': row('bold', 'often', true, false),
  'row-drop': row('bold', 'rare', true, false),
  'menu-toggle': row('bold', 'often', true, false),
  'dialog-open': row('bold', 'often', true, false),
  'dialog-close': row('bold', 'often', true, false),
  'fx-power-up': row('bold', 'rare', true, true),
  'scroll-bump': row('bold', 'rare', false, false),
  'run-start': row('bold', 'often', true, false),
  'env-switch': row('bold', 'rare', true, true),
  'var-resolve': row('bold', 'often', true, false),
  'var-missing': row('bold', 'rare', true, true),
  'sync-push': row('bold', 'rare', true, true),
  'sync-conflict': row('bold', 'rare', false, true),
  'readiness-change': row('bold', 'often', true, false),
  'file-drop': row('bold', 'rare', true, true),
  'import-done': row('bold', 'rare', true, true),
  'sign-in': row('bold', 'rare', true, true),
  'token-refresh': row('bold', 'rare', false, false),
  'sign-out': row('bold', 'rare', true, true),
  'step-reorder': row('bold', 'rare', true, false),
  'run-stop': row('bold', 'rare', true, true),
  delete: row('bold', 'often', true, false),
  undo: row('bold', 'rare', true, false),
  rename: row('bold', 'often', true, false),
  'empty-appear': row('bold', 'often', true, false),
  'skeleton-in': row('bold', 'often', false, false),
  'load-done': row('bold', 'often', true, false),
  'first-welcome': row('bold', 'rare', true, true),
  'step-combo': row('bold', 'often', true, true),
  'step-combo-break': row('bold', 'rare', true, true),
  'streak-up': row('bold', 'rare', true, true),
  'streak-break': row('bold', 'rare', true, true),
} as const satisfies Record<string, EffectSpec>

export type EffectKind = keyof typeof EFFECTS

/** Level numbers from section 4.3; Subtle is the identity, so the shipped nine are unchanged. */
export const LEVEL_NUMBERS: Record<Level, { count: number; size: number; life: number; speed: number; amp: number; letter: number }> = {
  subtle: { count: 1, size: 1, life: 1, speed: 1, amp: 4, letter: 20 },
  bold: { count: 1.8, size: 1.4, life: 1.7, speed: 1.25, amp: 6, letter: 28 },
  crazy: { count: 3, size: 1.9, life: 2.1, speed: 1.5, amp: 12, letter: 46 },
  anime: { count: 3.6, size: 2.3, life: 2.4, speed: 1.7, amp: 16, letter: 64 },
}

const RANK: Record<AnimeLevel, number> = { off: 0, subtle: 1, bold: 2, crazy: 3, anime: 4 }

export function levelRank(level: AnimeLevel): number {
  return RANK[level]
}

export function isEffectKind(kind: string): kind is EffectKind {
  return Object.hasOwn(EFFECTS, kind)
}
