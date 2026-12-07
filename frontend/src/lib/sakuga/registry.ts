/**
 * The effect registry's data: every effect id with its catalogue defaults (docs/plans/SAKUGA-FX-2.md
 * section 3.1) and the level multipliers (section 4.3). It is a plain table keyed by id, not a
 * plugin point. It is small and has no engine code, so `index.ts` reads it without loading the
 * lazy engine chunk; what an effect looks like (`kinds.ts`) and sounds like (`sound.ts`) loads
 * only when something plays.
 */

import type { PopKind } from './engine'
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
  /** menu-toggle: the menu's popup, swept by the slash or the scan lines. */
  menu?: Element | null
  /** env-switch: the top bar, swept by the environment's band. */
  bar?: Element | null
  /** response-slam: the response panel, shaken when the status is 4xx or 5xx. */
  panel?: Element | null
  /** scroll-bump: which end of the scrolling area was hit. */
  edge?: 'top' | 'bottom'
  /** search-results: the result rows the marks run down (the first few are drawn). */
  rows?: readonly Element[]
  /** type-key: the typed character, floated up off the caret from Bold. */
  char?: string
  /** type-enter: the caret's viewport point, where the ring and the burst fire (the slash runs under the input). */
  caret?: { x: number; y: number }
  /** var-missing: the field that gives a short shake. */
  shake?: Element | null
}

/** What `playEffect` accepts beyond `EffectOptions`. */
export interface PlayOptions extends EffectOptions {
  /** The Tune panel's preview: skips the minimum level, the Tune choices and the rate limit. */
  force?: boolean
  /** With `force`: the level to play at, whatever the user's level is (even `off`). */
  level?: Level
}

/**
 * The extras a level adds on top of an effect, as data (the demo's `c.boost({...})`): each key
 * is the lowest level it turns on at (`{ ring: 'bold' }` = "a ring from Bold"). The Anime
 * opening ones (`art`, `sweep`, `title`, `freeze`) play only at that level, on rare big moments.
 */
export interface BoostSpec {
  ring?: Level
  /** Radius a ring gains (px, before the level's size multiplier). */
  ringGrow?: number
  frame?: Level
  brackets?: Level
  speed?: Level
  /** Outer radius of the speed lines (px). */
  speedR?: number
  flash?: Level
  /** Ink splash (Wanderer) / shard burst (Duelist). */
  splash?: Level
  /** One inversion of the whole window. */
  impact?: Level
  /** Red and cyan edges on the whole window (Duelist only). */
  chroma?: Level
  /** Screen shake from this level; `shakeK` scales the level's amplitude. */
  shake?: Level
  shakeK?: number
  /** Lettering `text` from this level. */
  letter?: Level
  text?: string
  /** The extras take the danger red instead of the accent. */
  danger?: boolean
  /** The extras take this colour (the response status colour) instead of the accent. */
  colour?: string
  /** Full-frame art and long sweeps (Anime opening only). */
  art?: boolean
  sweep?: boolean
  /** Title card: the Japanese title and its English subtitle (Anime opening only). */
  title?: readonly [string, string]
  /** Freeze frame length in ms (Anime opening only). */
  freeze?: number
  /**
   * ms the level extras wait, so they land with a delayed burst (the power-up's gather, then
   * burst). The Anime opening art, title card and freeze frame still start at once.
   */
  delay?: number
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
  /** One DOM class on the target (transform and opacity only, so it never hides text). */
  pop?: PopKind
  /** The per-level extras; a function when they depend on the moment (the response status). */
  boost: BoostSpec | ((options: EffectOptions) => BoostSpec)
}

/** The response status colour of `response-slam`: 2xx accent, 3xx blue, 4xx yellow, 5xx danger (docs/rules/postman-ui.md). */
function slamBoost({ status = 200 }: EffectOptions): BoostSpec {
  const heavy = status >= 400
  const failed = status >= 500
  return {
    colour: failed ? undefined : status >= 400 ? '#eab308' : status >= 300 ? '#3b82f6' : undefined,
    danger: failed,
    brackets: 'crazy',
    speed: heavy ? 'bold' : 'crazy',
    letter: 'crazy',
    text: String(status),
    shake: heavy ? 'bold' : undefined,
    shakeK: failed ? 1 : 0.6,
    splash: failed ? 'crazy' : undefined,
    impact: failed ? 'crazy' : undefined,
    chroma: failed ? 'crazy' : undefined,
  }
}

/** The new method's colour and name come from the caller (`MethodSelector`); without them the extras take the accent. */
function methodBoost({ colour, name }: EffectOptions): BoostSpec {
  return { colour, speed: 'crazy', speedR: 90, letter: 'crazy', text: name ? `${name}!` : undefined }
}

/** The environment's colour and name come from the caller (`TopBar`); Production flashes at Go crazy already, the others at Anime opening. */
function envBoost({ colour, name, prod }: EffectOptions): BoostSpec {
  return { colour, brackets: 'bold', flash: prod ? 'crazy' : 'anime', speed: 'crazy', letter: 'crazy', text: name ? `${name}!` : undefined }
}

/** The title card ("episode one") is only for the first sign-in of the browser session. */
function signInBoost({ first }: EffectOptions): BoostSpec {
  return {
    flash: 'anime', speed: 'crazy', speedR: 200,
    art: first === true, title: first === true ? ['開幕', 'EPISODE 1'] : undefined,
  }
}

/** Readiness got better (fewer gaps) or worse: a worse count takes the danger red. */
function readinessBoost({ dir }: EffectOptions): BoostSpec {
  return { frame: 'crazy', danger: dir === 'down' }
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
 * The nine `subtle` rows are the shipped effects, with their per-level `boost` data (and the
 * power-up's); the other rows get theirs with the slice that wires them. `sync-conflict` is
 * parked (no caller until a sync conflict exists).
 */
export const EFFECTS = {
  'send-ok': row('subtle', 'often', true, false, {
    boost: { ring: 'bold', frame: 'bold', speed: 'crazy', flash: 'crazy', letter: 'crazy', text: 'シュッ!' },
  }),
  'send-fail': row('subtle', 'often', true, false, {
    shakeTarget: true,
    boost: {
      danger: true, ring: 'bold', frame: 'bold', shake: 'bold', speed: 'crazy', impact: 'crazy',
      chroma: 'crazy', splash: 'crazy', letter: 'crazy', text: 'ガッ!',
    },
  }),
  save: row('subtle', 'often', true, false, {
    boost: { ring: 'bold', frame: 'bold', speed: 'crazy', letter: 'crazy', text: 'ピッ!' },
  }),
  'run-charge': row('subtle', 'often', true, false, { boost: { brackets: 'bold', ring: 'crazy', ringGrow: 20 } }),
  'run-pass': row('subtle', 'rare', true, true, {
    boost: {
      ring: 'bold', frame: 'bold', speed: 'bold', flash: 'crazy', splash: 'crazy', impact: 'crazy',
      art: true, sweep: true, title: ['勝利', 'VICTORY'], freeze: 520,
    },
  }),
  'run-fail': row('subtle', 'rare', true, true, {
    shakeTarget: true,
    boost: {
      danger: true, ring: 'bold', frame: 'bold', shake: 'bold', speed: 'bold', impact: 'crazy',
      chroma: 'crazy', splash: 'crazy', art: true, title: ['敗北', 'DEFEAT'], freeze: 600,
    },
  }),
  toast: row('subtle', 'often', true, false, { boost: { frame: 'bold', ring: 'crazy', ringGrow: 24 } }),
  tick: row('subtle', 'constant', true, false, { boost: { ring: 'bold', ringGrow: 16, frame: 'crazy' } }),
  theme: row('subtle', 'rare', true, true, {
    boost: {
      ring: 'bold', ringGrow: 60, flash: 'crazy', speed: 'crazy', impact: 'crazy',
      art: true, title: ['新世界', 'A NEW WORLD'],
    },
  }),
  'tab-switch': row('bold', 'often', true, false, {
    minGap: 60,
    boost: { ring: 'crazy', ringGrow: 26, frame: 'crazy' },
  }),
  'tab-open': row('bold', 'often', true, false, {
    pop: 'pop-in',
    boost: { ring: 'bold', ringGrow: 22, brackets: 'crazy', speed: 'crazy', speedR: 70 },
  }),
  'tab-close': row('bold', 'often', true, false, {
    boost: { danger: true, splash: 'crazy', speed: 'crazy', speedR: 80 },
  }),
  // minGap 40 ms (the demo's): a held key draws one speck per 40 ms; every keystroke still sounds.
  'type-key': row('bold', 'constant', false, true, { minGap: 40 }),
  'type-enter': row('bold', 'often', true, true, { boost: { frame: 'bold' } }),
  'focus-ignite': row('bold', 'constant', false, false, { minGap: 250, boost: { frame: 'crazy' } }),
  'search-open': row('bold', 'often', true, false, {
    boost: { brackets: 'bold', speed: 'crazy', flash: 'crazy', speedR: 160 },
  }),
  'search-key': row('bold', 'constant', false, true, { minGap: 35 }),
  'search-results': row('bold', 'often', true, false),
  'search-move': row('bold', 'constant', false, false, { minGap: 50 }),
  'search-choose': row('bold', 'often', true, false, {
    boost: { brackets: 'bold', speed: 'crazy', flash: 'crazy', text: 'ピッ!', letter: 'crazy' },
  }),
  'folder-toggle': row('bold', 'often', true, false, { boost: { frame: 'crazy', ring: 'crazy', ringGrow: 22 } }),
  // No flash: a click on a row is the sidebar's most frequent action (the demo's own note: speed lines are already a lot here).
  'endpoint-select': row('bold', 'often', true, false, { boost: { speed: 'crazy', speedR: 90 } }),
  'tree-hover': row('bold', 'constant', false, true, { minGap: 140 }),
  // The extras take the new method's colour (docs/rules/postman-ui.md); the verb is lettered from Go crazy.
  'method-change': row('bold', 'often', true, false, { boost: methodBoost }),
  'subtab-switch': row('bold', 'often', true, false, {
    minGap: 60,
    boost: { ring: 'crazy', ringGrow: 20, frame: 'crazy' },
  }),
  'send-hover': row('bold', 'often', false, false, {
    minGap: 700,
    boost: { brackets: 'bold', ring: 'crazy', ringGrow: 24 },
  }),
  'send-press': row('bold', 'often', true, false, {
    pop: 'squash',
    boost: { frame: 'bold', speed: 'crazy', speedR: 80 },
  }),
  'response-slam': row('bold', 'often', true, false, { boost: slamBoost }),
  'response-glitch': row('bold', 'rare', true, true, {
    shakeTarget: true,
    boost: { danger: true, chroma: 'bold', shake: 'crazy', shakeK: 0.5, text: 'ザザッ!', letter: 'crazy' },
  }),
  'copy-pop': row('bold', 'often', true, false, { boost: { text: 'コピ!', letter: 'crazy' } }),
  'row-add': row('bold', 'often', true, false, { pop: 'pop-in', boost: { ring: 'bold', ringGrow: 26, speed: 'crazy', speedR: 80 } }),
  'row-remove': row('bold', 'often', true, false, { boost: { danger: true, splash: 'crazy' } }),
  untick: row('bold', 'constant', true, false, { boost: { ring: 'crazy', ringGrow: -14 } }),
  'row-pickup': row('bold', 'often', true, false, { boost: { speed: 'crazy', speedR: 70 } }),
  // No screen shake (the demo shook at Go crazy): the plan keeps shake for failures.
  'row-drop': row('bold', 'rare', true, false),
  // Each arriving line in the import's scrolling progress log: silent and rate-limited (an import logs hundreds of lines in seconds).
  'import-row': row('bold', 'constant', true, false, { pop: 'pop-in', minGap: 90 }),
  'menu-toggle': row('bold', 'often', true, false, { boost: { frame: 'crazy', speed: 'crazy', speedR: 80 } }),
  // No flash on a dialog (the demo's own note: a Go crazy flash on every dialog would tire) and no pop: the dialog already animates in and its position is a transform.
  'dialog-open': row('bold', 'often', true, false, { boost: { speed: 'crazy', speedR: 220 } }),
  'dialog-close': row('bold', 'often', true, false, { boost: { ring: 'crazy', ringGrow: -40 } }),
  'fx-power-up': row('bold', 'rare', true, true, {
    boost: {
      flash: 'bold', letter: 'bold', text: 'ゴゴゴ!', speed: 'crazy', speedR: 160,
      impact: 'crazy', art: true, title: ['覚醒', 'AWAKENING'], delay: 300,
    },
  }),
  'scroll-bump': row('bold', 'rare', false, false, { minGap: 600, boost: { speed: 'crazy', speedR: 60 } }),
  'run-start': row('bold', 'often', true, false, { boost: { ring: 'bold', frame: 'bold', speed: 'crazy', speedR: 100 } }),
  'env-switch': row('bold', 'rare', true, true, { boost: envBoost }),
  'var-resolve': row('bold', 'often', true, false, { boost: { speed: 'crazy', speedR: 70 } }),
  // The demo also shook the screen at Go crazy; a missing value is a warning, not a failure, so only the field shakes (plan 2.1, section 5).
  'var-missing': row('bold', 'rare', true, true, {
    boost: { colour: '#eab308', ring: 'bold', ringGrow: 40, flash: 'anime', speed: 'crazy', speedR: 90 },
  }),
  'sync-push': row('bold', 'rare', true, true, { boost: { speed: 'crazy', speedR: 90, flash: 'anime', art: true } }),
  'sync-conflict': row('bold', 'rare', false, true),
  'readiness-change': row('bold', 'often', true, false, { boost: readinessBoost }),
  // The zone bounces through `pop`. No screen shake (the demo shook at Go crazy): the plan keeps shake for failures.
  'file-drop': row('bold', 'rare', true, true, { pop: 'squash', boost: { frame: 'bold', speed: 'crazy', speedR: 130 } }),
  // The title card is skipped while a dialog is open (plan section 5), and the report always shows in one: it plays only if the report is ever shown without a dialog.
  'import-done': row('bold', 'rare', true, true, {
    // Squash, not pop-in: pop-in starts at opacity 0 and the line it lands on is dialog text.
    pop: 'squash',
    boost: { flash: 'anime', speed: 'crazy', speedR: 150, text: 'ピシッ!', letter: 'crazy', art: true, title: ['完了', 'IMPORT COMPLETE'] },
  }),
  'sign-in': row('bold', 'rare', true, true, { boost: signInBoost }),
  'token-refresh': row('bold', 'rare', false, false, { boost: { frame: 'anime' } }),
  'sign-out': row('bold', 'rare', true, true, { boost: { ring: 'bold', ringGrow: 60, flash: 'anime', speed: 'crazy', speedR: 150 } }),
  'step-reorder': row('bold', 'rare', true, false, { boost: { frame: 'crazy', speed: 'anime', speedR: 70 } }),
  'run-stop': row('bold', 'rare', true, true, {
    shakeTarget: true,
    boost: { danger: true, shake: 'crazy', shakeK: 0.5, speed: 'crazy', speedR: 120, impact: 'anime' },
  }),
  delete: row('bold', 'often', true, false, {
    boost: { danger: true, ring: 'crazy', splash: 'crazy', speed: 'anime', speedR: 90 },
  }),
  undo: row('bold', 'rare', true, false, { boost: { ring: 'crazy', ringGrow: -30, flash: 'anime' } }),
  rename: row('bold', 'often', true, false, { boost: { frame: 'crazy', ring: 'crazy', ringGrow: 24 } }),
  'empty-appear': row('bold', 'often', true, false, { boost: { speed: 'anime', speedR: 80 } }),
  'skeleton-in': row('bold', 'often', false, false, { boost: { frame: 'crazy' } }),
  'load-done': row('bold', 'often', true, false, { boost: { frame: 'crazy', speed: 'anime', speedR: 120 } }),
  'first-welcome': row('bold', 'rare', true, true, {
    boost: { flash: 'crazy', speed: 'bold', speedR: 220, text: 'ようこそ!', letter: 'bold', art: true, title: ['ようこそ', 'WELCOME TO POSTBOY'] },
  }),
  // Full-frame art only for a long combo (Anime opening, from ×5), never a title card.
  'step-combo': row('bold', 'often', true, true, { boost: (options) => ((options.n ?? 1) >= 5 ? { art: true } : {}) }),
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

/** The extras `kind` adds at a level, for this moment's `options`. */
export function boostOf(kind: EffectKind, options: EffectOptions = {}): BoostSpec {
  const { boost } = EFFECTS[kind]
  return typeof boost === 'function' ? boost(options) : boost
}

export function isEffectKind(kind: string): kind is EffectKind {
  return Object.hasOwn(EFFECTS, kind)
}
