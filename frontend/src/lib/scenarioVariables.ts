import { resolveJsonPath } from '@/lib/jsonPath'
import type { VariableExtractionRule } from '@/types/scenario'

function parseBody(raw: string | null): unknown {
  if (!raw) return undefined
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

/**
 * Applies a step's `extract` rules to a single thread's response body,
 * returning the variables that thread would contribute to the shared pool.
 * Pure and synchronous — unresolved paths are skipped (no partial-key writes).
 */
export function extractVariables(
  rules: VariableExtractionRule[] | undefined,
  responseBody: string | null,
): Record<string, string> {
  if (!rules || rules.length === 0) return {}
  const body = parseBody(responseBody)
  if (body === undefined) return {}

  const extracted: Record<string, string> = {}
  for (const rule of rules) {
    const key = rule.variableKey.trim()
    if (!key) continue
    const value = resolveJsonPath(body, rule.jsonPath)
    if (value === null) continue
    extracted[key] = value
  }
  return extracted
}

/**
 * Merges every thread's extracted variables from one step into a single pool,
 * for the "Shared Thread Variables" coordinator. Threads are merged in ascending
 * `threadIndex` order — a later thread index overwrites an earlier one on key
 * collision — so the outcome is deterministic and reproducible across runs
 * regardless of which thread's response actually resolved first over the wire.
 */
export function mergeThreadVariables(
  rules: VariableExtractionRule[] | undefined,
  threadIndexes: number[],
  responseBodies: Array<string | null | undefined>,
): Record<string, string> {
  if (!rules || rules.length === 0) return {}

  const merged: Record<string, string> = {}
  const ordered = [...threadIndexes].sort((a, b) => a - b)
  for (const threadIndex of ordered) {
    Object.assign(merged, extractVariables(rules, responseBodies[threadIndex] ?? null))
  }
  return merged
}

/** Where one extracted value goes besides the run's own pool (WF-06). */
export interface ExtractedVariableWrites {
  /** `scope: 'workflow'` values — kept inside the Workflow, never written to a variable store. */
  workflow: Record<string, string>
  /** Every other rule's value, for the real store it names (a missing scope is `'env'`, as
   * rules saved before WF-06 always meant). */
  persisted: Array<{ key: string; value: string; scope: 'env' | 'project' | 'global' }>
}

/** Sorts a step's `extracted` values (from `extractVariables`/`mergeThreadVariables`) by each
 * rule's scope. A rule whose path resolved nothing is left out of both. */
export function splitExtractedByScope(
  rules: VariableExtractionRule[] | null | undefined,
  extracted: Record<string, string>,
): ExtractedVariableWrites {
  const writes: ExtractedVariableWrites = { workflow: {}, persisted: [] }
  for (const rule of rules ?? []) {
    const key = rule.variableKey.trim()
    const value = extracted[key]
    if (!key || value === undefined) continue
    const scope = rule.scope ?? 'env'
    if (scope === 'workflow') writes.workflow[key] = value
    else writes.persisted.push({ key, value, scope })
  }
  return writes
}
