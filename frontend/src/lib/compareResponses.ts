import { parseJsonExact } from '@/lib/parseJsonExact'
import { isJsonContainer } from '@/lib/readableJson'
import { diffText, type DiffSegment } from '@/lib/textDiff'

/** One environment's side of the comparison of two response bodies. */
export interface BodySide {
  /** The parsed body, when it is a JSON object or list. */
  json: Record<string, unknown> | unknown[] | null
  /** What differs on this side, by JSON path (read with `markFor`). */
  marks: Map<string, string>
  /** What differs about the body as a whole, when the two cannot be compared field by field. */
  note: string | null
  /** Two text bodies with "Also mark values": the shared text and what only this side holds. */
  segments: DiffSegment[] | null
}

export interface BodyComparison {
  first: BodySide
  second: BodySide
  count: number
}

export interface CompareOptions {
  /** Also compare values, and lists item by item instead of by the fields their items hold. */
  values: boolean
  firstName: string
  secondName: string
}

/** Every item of a list shares one path when only shapes are compared: `items[3].id` is `items[].id`. */
const shapePath = (path: string) => path.replace(/\[\d+\]/g, '[]')

export function markFor(side: BodySide, path: string, values: boolean): string | null {
  return side.marks.get(values ? path : shapePath(path)) ?? null
}

/** For each object or list of a side, by its path: how many differences are marked below it. */
export function marksInside(side: BodySide, values: boolean): Map<string, number> {
  const inside = new Map<string, number>()
  const walk = (value: unknown, path: string): Set<string> => {
    const found = new Set<string>()
    if (!isJsonContainer(value)) return found
    const children: [string, unknown][] = Array.isArray(value)
      ? (value as unknown[]).map((child, i) => [`${path}[${i}]`, child])
      : Object.entries(value).map(([key, child]) => [childPath(path, key), child])
    for (const [at, child] of children) {
      const key = values ? at : shapePath(at)
      if (side.marks.has(key)) found.add(key)
      for (const below of walk(child, at)) found.add(below)
    }
    if (found.size > 0) inside.set(path, found.size)
    return found
  }
  walk(side.json, '')
  return inside
}

function typeName(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'list'
  if (typeof value === 'string') return 'text'
  if (typeof value === 'boolean') return 'true/false'
  // A whole number past 2^53 is still a number.
  if (typeof value === 'bigint') return 'number'
  return typeof value
}

const typesOf = (values: unknown[]) => [...new Set(values.map(typeName))].sort().join(' or ')

const objectsOf = (values: unknown[]) =>
  values.filter((v): v is Record<string, unknown> => isJsonContainer(v) && !Array.isArray(v))

const has = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key)

const childPath = (path: string, key: string) => (path ? `${path}.${key}` : key)

const shown = (value: unknown) => {
  // `JSON.stringify` throws on a bigint.
  const text = typeof value === 'bigint' ? String(value) : JSON.stringify(value)
  return text.length > 40 ? `${text.slice(0, 40)}…` : text
}

interface Marks {
  first: Map<string, string>
  second: Map<string, string>
  count: number
  options: CompareOptions
}

function markBoth(marks: Marks, path: string, note: string) {
  marks.first.set(path, note)
  marks.second.set(path, note)
  marks.count++
}

/** Marks a field only one side holds, on the side that has it. */
function markMissing(marks: Marks, path: string, inFirst: boolean) {
  const side = inFirst ? marks.first : marks.second
  side.set(path, `missing in ${inFirst ? marks.options.secondName : marks.options.firstName}`)
  marks.count++
}

/** Shapes only: each side is every value found at `path`, so a list is judged by all its items together and a
 *  different item count is not a difference. An empty list says nothing about its items. */
function compareShapes(marks: Marks, path: string, first: unknown[], second: unknown[]) {
  if (first.length === 0 || second.length === 0) return
  const firstTypes = typesOf(first)
  const secondTypes = typesOf(second)
  if (firstTypes !== secondTypes) markBoth(marks, shapePath(path), `${firstTypes} → ${secondTypes}`)

  const firstObjects = objectsOf(first)
  const secondObjects = objectsOf(second)
  if (firstObjects.length > 0 && secondObjects.length > 0) {
    const keys = new Set([...firstObjects, ...secondObjects].flatMap((o) => Object.keys(o)))
    for (const key of keys) {
      const a = firstObjects.flatMap((o) => (has(o, key) ? [o[key]] : []))
      const b = secondObjects.flatMap((o) => (has(o, key) ? [o[key]] : []))
      const at = childPath(path, key)
      if (a.length === 0) markMissing(marks, shapePath(at), false)
      else if (b.length === 0) markMissing(marks, shapePath(at), true)
      else compareShapes(marks, at, a, b)
    }
  }

  const items = (values: unknown[]) => values.flatMap((v) => (Array.isArray(v) ? (v as unknown[]) : []))
  compareShapes(marks, `${path}[]`, items(first), items(second))
}

/** Shapes and values, lists by position. */
function compareValues(marks: Marks, path: string, first: unknown, second: unknown) {
  const type = typeName(first)
  if (type !== typeName(second)) {
    markBoth(marks, path, `${type} → ${typeName(second)}`)
    return
  }
  if (Array.isArray(first)) {
    const other = second as unknown[]
    for (let i = 0; i < Math.max(first.length, other.length); i++) {
      const at = `${path}[${i}]`
      if (i >= first.length) markMissing(marks, at, false)
      else if (i >= other.length) markMissing(marks, at, true)
      else compareValues(marks, at, first[i], other[i])
    }
    return
  }
  if (isJsonContainer(first)) {
    const a = first as Record<string, unknown>
    const b = second as Record<string, unknown>
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const at = childPath(path, key)
      if (!has(a, key)) markMissing(marks, at, false)
      else if (!has(b, key)) markMissing(marks, at, true)
      else compareValues(marks, at, a[key], b[key])
    }
    return
  }
  if (first !== second) markBoth(marks, path, `${shown(first)} → ${shown(second)}`)
}

/** `parseJsonContainer`, keeping the exact digits of big whole numbers. */
function parseBody(body: string): { ok: true; value: Record<string, unknown> | unknown[] } | { ok: false } {
  try {
    const value = parseJsonExact(body.trim())
    return isJsonContainer(value) ? { ok: true, value } : { ok: false }
  } catch {
    return { ok: false }
  }
}

export function compareBodies(firstBody: string, secondBody: string, options: CompareOptions): BodyComparison {
  const a = parseBody(firstBody)
  const b = parseBody(secondBody)
  const marks: Marks = { first: new Map(), second: new Map(), count: 0, options }
  let note: string | null = null
  let segments: DiffSegment[] | null = null

  if (a.ok && b.ok) {
    if (options.values) compareValues(marks, '', a.value, b.value)
    else compareShapes(marks, '', [a.value], [b.value])
  } else {
    const kind = (parsed: typeof a, body: string) => (parsed.ok ? typeName(parsed.value) : body.trim() ? 'text' : 'empty')
    const firstKind = kind(a, firstBody)
    const secondKind = kind(b, secondBody)
    if (firstKind !== secondKind) {
      note = `${firstKind} → ${secondKind}`
      marks.count = 1
    } else if (options.values && firstBody !== secondBody) {
      segments = diffText(firstBody, secondBody)
      marks.count = 1
    }
  }

  const side = (parsed: typeof a, own: Map<string, string>, drop: DiffSegment['kind']): BodySide => ({
    json: parsed.ok ? parsed.value : null,
    marks: own,
    note,
    segments: segments?.filter((s) => s.kind !== drop) ?? null,
  })
  return { first: side(a, marks.first, 'added'), second: side(b, marks.second, 'removed'), count: marks.count }
}
