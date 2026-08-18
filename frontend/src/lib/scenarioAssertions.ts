import { validateDrift } from '@/lib/driftValidator'
import type { FieldsByResourceId } from '@/lib/driftValidator'
import type {
  AssertionResult,
  BatchAssertion,
  PerThreadAssertion,
} from '@/types/scenario'

function getPath(body: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (acc === null || typeof acc !== 'object') return undefined
    return (acc as Record<string, unknown>)[key]
  }, body)
}

function parseBody(raw: string | null): unknown {
  if (!raw) return undefined
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

function compareCount(actual: number, operator: 'eq' | 'lte' | 'gte', expected: number): boolean {
  if (operator === 'eq') return actual === expected
  if (operator === 'lte') return actual <= expected
  return actual >= expected
}

/**
 * Evaluates one thread's response against a step's `perThread` assertion rules
 * (Structural & Value Assertions). Pure and synchronous — `fieldsByResourceId` must
 * already be resolved by the caller (see `useRunScenarioSuite`'s schema pre-fetch)
 * since a `schema` assertion needs another Resource's own field list.
 */
export function evaluatePerThreadAssertions(
  assertions: PerThreadAssertion[] | undefined,
  thread: { responseStatus: number | null; responseBody: string | null },
  fieldsByResourceId?: FieldsByResourceId,
): AssertionResult[] {
  if (!assertions || assertions.length === 0) return []
  const body = parseBody(thread.responseBody)

  return assertions.map((assertion): AssertionResult => {
    switch (assertion.type) {
      case 'status': {
        const actual = thread.responseStatus
        const pass = assertion.operator === 'eq' ? actual === assertion.expected : actual !== assertion.expected
        return { pass, label: `status ${assertion.operator} ${assertion.expected} (got ${actual ?? '—'})` }
      }
      case 'field': {
        const actual = getPath(body, assertion.path)
        const exists = actual !== undefined
        let pass: boolean
        if (assertion.operator === 'exists') pass = exists
        else if (assertion.operator === 'eq') pass = exists && actual === assertion.expected
        // `neq` requires the field to exist too (2026-08-17 audit "suspected" finding) — a
        // missing field is not meaningfully "not equal to X", and reporting it as a pass let
        // a typo'd `path` silently green a `neq` assertion that never inspected any value.
        else pass = exists && actual !== assertion.expected
        const suffix = assertion.operator === 'exists' ? '' : ` ${JSON.stringify(assertion.expected)}`
        return { pass, label: `${assertion.path} ${assertion.operator}${suffix}` }
      }
      case 'arrayLength': {
        const actual = getPath(body, assertion.path)
        const length = Array.isArray(actual) ? actual.length : null
        const pass = length !== null && compareCount(length, assertion.operator, assertion.expected)
        return {
          pass,
          label: `${assertion.path}.length ${assertion.operator} ${assertion.expected} (got ${length ?? '—'})`,
        }
      }
      case 'schema': {
        const fields = fieldsByResourceId?.get(assertion.resourceId)
        const pass = !!fields && validateDrift(fields, body).length === 0
        return { pass, label: `matches schema (${assertion.resourceId})` }
      }
    }
  })
}

/**
 * Evaluates the aggregate outcome of every thread in a step against `batch`
 * assertion rules (Multi-Thread Assertion Engine) — e.g. "exactly 1×201, 49×422".
 * Pure and synchronous.
 */
export function evaluateBatchAssertions(
  assertions: BatchAssertion[] | undefined,
  threads: { responseStatus: number | null }[],
): AssertionResult[] {
  if (!assertions || assertions.length === 0) return []

  return assertions.flatMap((assertion): AssertionResult[] => {
    if (assertion.type !== 'statusDistribution') return []
    return assertion.rules.map((rule): AssertionResult => {
      const actual = threads.filter((t) => t.responseStatus === rule.status).length
      const pass = compareCount(actual, rule.count.operator, rule.count.expected)
      return { pass, label: `${rule.status} × ${rule.count.operator} ${rule.count.expected} (got ${actual})` }
    })
  })
}
