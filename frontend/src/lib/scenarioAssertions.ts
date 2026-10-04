import { validateDrift } from '@/lib/driftValidator'
import type { FieldsByResourceId } from '@/lib/driftValidator'
import type { Field } from '@/types/field'
import type {
  AssertionResult,
  BatchAssertion,
  PerThreadAssertion,
} from '@/types/scenario'

/** What a `schema` assertion checks a body against: the fields at the root of the body and the
 *  field lists its nested fields point to. For the step's own endpoint Resource that is the
 *  endpoint's response root (`buildResponseRoot` — under `data`, a list, a paginator, extra
 *  fields); for any other Resource it is that Resource's own fields at the root. */
export interface SchemaContract {
  rootFields: Field[]
  fieldsByResourceId: FieldsByResourceId
}

/** Keyed by the `schema` assertion's `resourceId`. */
export type SchemaContractsByResourceId = Map<string, SchemaContract>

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

// ── Human-readable result vocabulary (2026-08-20 UX audit P2-8) ──────────────
// Results used to be printed as the stored rule's own internal shorthand (e.g.
// `201 × gte 1 (got 0)`) even though the authoring UI describes the same rule in
// plain English via Select rows — the fix is phrasing results in that same
// vocabulary, not the wire format.

function countWord(operator: 'eq' | 'lte' | 'gte'): string {
  if (operator === 'eq') return 'exactly'
  if (operator === 'lte') return 'at most'
  return 'at least'
}

function plural(count: number): string {
  return count === 1 ? '' : 's'
}

/**
 * Evaluates one thread's response against a step's `perThread` assertion rules
 * (Structural & Value Assertions). Pure and synchronous — `schemaContracts` must
 * already be resolved by the caller (see `useRunScenarioSuite`'s schema pre-fetch)
 * since a `schema` assertion needs a Resource's field lists.
 */
export function evaluatePerThreadAssertions(
  assertions: PerThreadAssertion[] | undefined,
  thread: { responseStatus: number | null; responseBody: string | null },
  schemaContracts?: SchemaContractsByResourceId,
): AssertionResult[] {
  if (!assertions || assertions.length === 0) return []
  const body = parseBody(thread.responseBody)

  return assertions.map((assertion): AssertionResult => {
    switch (assertion.type) {
      case 'status': {
        const actual = thread.responseStatus
        const pass = assertion.operator === 'eq' ? actual === assertion.expected : actual !== assertion.expected
        const verb = assertion.operator === 'eq' ? 'to be' : 'not to be'
        return { pass, label: `Expected status ${verb} ${assertion.expected} — got ${actual ?? 'nothing'}` }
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
        if (assertion.operator === 'exists') {
          return { pass, label: `Expected ${assertion.path} to exist${pass ? '' : ' — but it was missing'}` }
        }
        const expectedText = JSON.stringify(assertion.expected)
        if (assertion.operator === 'eq') {
          const gotText = exists ? JSON.stringify(actual) : 'nothing'
          return { pass, label: `Expected ${assertion.path} to equal ${expectedText}${pass ? '' : ` — got ${gotText}`}` }
        }
        return { pass, label: `Expected ${assertion.path} not to equal ${expectedText}${pass ? '' : ' — but it did'}` }
      }
      case 'arrayLength': {
        const actual = getPath(body, assertion.path)
        const length = Array.isArray(actual) ? actual.length : null
        const pass = length !== null && compareCount(length, assertion.operator, assertion.expected)
        const wanted = `${countWord(assertion.operator)} ${assertion.expected} item${plural(assertion.expected)}`
        return {
          pass,
          label: `Expected ${assertion.path} to have ${wanted} — got ${length ?? 'none'}`,
        }
      }
      case 'schema': {
        const contract = schemaContracts?.get(assertion.resourceId)
        if (!contract) return { pass: false, label: 'Expected response to match its linked contract schema — contract not loaded' }
        const pass = validateDrift(contract.rootFields, body, contract.fieldsByResourceId).length === 0
        return { pass, label: `Expected response to match its linked contract schema${pass ? '' : ' — drift detected'}` }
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
      const wanted = `${countWord(rule.count.operator)} ${rule.count.expected} response${plural(rule.count.expected)}`
      return { pass, label: `Expected ${wanted} with status ${rule.status} — got ${actual}` }
    })
  })
}
