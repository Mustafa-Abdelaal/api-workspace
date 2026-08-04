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
