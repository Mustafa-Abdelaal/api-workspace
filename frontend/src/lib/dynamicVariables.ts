/**
 * The four built-in dynamic variables. Each `{{$name}}` gets a fresh value every time it is
 * interpolated (every Send, every Workflow thread, every occurrence), like Postman's. The names
 * are reserved: `interpolate` answers them before it looks at any scope, so a variable of the
 * same name (an earlier Postman import seeded empty ones) can never shadow them.
 */

export interface DynamicVariable {
  name: string
  /** The short line shown in the `{{` popup and the chip's tooltip. */
  hint: string
  generate: () => string
  /** Regex source matching any value `generate` can return. */
  pattern: string
}

const EMAIL_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

function randomEmail(): string {
  let local = ''
  for (let i = 0; i < 10; i++) {
    local += EMAIL_ALPHABET[Math.floor(Math.random() * EMAIL_ALPHABET.length)]
  }
  return `${local}@example.com`
}

export const DYNAMIC_VARIABLES: readonly DynamicVariable[] = [
  { name: '$guid', hint: 'random UUID', generate: () => crypto.randomUUID(), pattern: '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}' },
  { name: '$timestamp', hint: 'Unix seconds', generate: () => String(Math.floor(Date.now() / 1000)), pattern: '\\d+' },
  { name: '$randomInt', hint: '0–1000', generate: () => String(Math.floor(Math.random() * 1001)), pattern: '\\d+' },
  { name: '$randomEmail', hint: 'random email', generate: randomEmail, pattern: '[a-z0-9]+@example\\.com' },
]

/** Digits only, so a held marker passes through resolving, masking and a bare spot in a JSON body. */
const HELD = '73019284650'

/** Regex source finding a held marker; its group is the index into `DYNAMIC_VARIABLES`. */
export const HELD_MARKER_SOURCE = `${HELD}([0-${DYNAMIC_VARIABLES.length - 1}])`

/** `template` with each built-in marker swapped for a stand-in that `interpolate` leaves alone, for
 *  comparing a template with a value it was sent as (every resolve of the marker itself is new). */
export function holdDynamicMarkers(template: string): string {
  return template.replace(/\{\{([^}]+)}}/g, (match, rawKey: string) => {
    const index = DYNAMIC_VARIABLES.findIndex((v) => v.name === rawKey.trim())
    return index === -1 ? match : `${HELD}${index}`
  })
}

const BY_NAME = new Map(DYNAMIC_VARIABLES.map((v) => [v.name, v]))

/** True when `key` (trimmed) is one of the four built-in names. */
export function isDynamicVariable(key: string): boolean {
  return BY_NAME.has(key.trim())
}

/** A fresh value for a built-in name, or `null` when `key` is not one. */
export function generateDynamicValue(key: string): string | null {
  return BY_NAME.get(key.trim())?.generate() ?? null
}

/** The popup/tooltip hint for a built-in name, or `null` when `key` is not one. */
export function dynamicVariableHint(key: string): string | null {
  return BY_NAME.get(key.trim())?.hint ?? null
}
