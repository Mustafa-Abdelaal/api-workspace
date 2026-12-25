import { describe, expect, it } from 'vitest'
import { evaluateBatchAssertions, evaluatePerThreadAssertions, summarizeStepRules } from './scenarioAssertions'
import { buildResponseRoot, withBuiltinFieldLists } from './responseContract'
import type { Field } from '@/types/field'
import type { BatchAssertion, PerThreadAssertion } from '@/types/scenario'

function field(overrides: Partial<Field> & { name: string; type: Field['type'] }): Field {
  return {
    id: `field-${overrides.name}`,
    fieldable_id: 'resource-1',
    fieldable_type: 'resource',
    required: true,
    nullable: false,
    default_value: null,
    example: null,
    description: null,
    enum_values: null,
    enum_labels: null, sample_value: null, alternatives: null,
    resource_id: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

describe('evaluatePerThreadAssertions', () => {
  it('returns an empty array when no assertions are configured', () => {
    expect(evaluatePerThreadAssertions(undefined, { responseStatus: 200, responseBody: null })).toEqual([])
    expect(evaluatePerThreadAssertions([], { responseStatus: 200, responseBody: null })).toEqual([])
  })

  // ── status ───────────────────────────────────────────────────────────────

  it('status eq passes when the response status matches', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'status', operator: 'eq', expected: 201 }]
    const result = evaluatePerThreadAssertions(assertions, { responseStatus: 201, responseBody: null })
    expect(result[0].pass).toBe(true)
  })

  it('status eq fails when the response status does not match', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'status', operator: 'eq', expected: 201 }]
    const result = evaluatePerThreadAssertions(assertions, { responseStatus: 422, responseBody: null })
    expect(result[0].pass).toBe(false)
  })

  it('status neq passes when the response status differs', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'status', operator: 'neq', expected: 500 }]
    const result = evaluatePerThreadAssertions(assertions, { responseStatus: 201, responseBody: null })
    expect(result[0].pass).toBe(true)
  })

  it('status neq fails when the response status matches the forbidden value', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'status', operator: 'neq', expected: 500 }]
    const result = evaluatePerThreadAssertions(assertions, { responseStatus: 500, responseBody: null })
    expect(result[0].pass).toBe(false)
  })

  // ── field ────────────────────────────────────────────────────────────────

  it('field exists passes when the dot-path resolves to a defined value', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'field', path: 'data.id', operator: 'exists' }]
    const body = JSON.stringify({ data: { id: '123' } })
    expect(evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: body })[0].pass).toBe(true)
  })

  it('field exists fails when the dot-path is absent', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'field', path: 'data.id', operator: 'exists' }]
    const body = JSON.stringify({ data: {} })
    expect(evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: body })[0].pass).toBe(false)
  })

  it('field eq passes when the value matches expected', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'field', path: 'status', operator: 'eq', expected: 'ok' }]
    const body = JSON.stringify({ status: 'ok' })
    expect(evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: body })[0].pass).toBe(true)
  })

  it('field neq fails when the key is absent entirely', () => {
    // 2026-08-17 audit "suspected" finding: a missing field used to pass `neq` unconditionally,
    // so a typo'd `path` silently greened an assertion that never inspected any real value.
    const assertions: PerThreadAssertion[] = [{ type: 'field', path: 'error', operator: 'neq', expected: 'boom' }]
    const body = JSON.stringify({ status: 'ok' })
    expect(evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: body })[0].pass).toBe(false)
  })

  it('field neq passes when the key exists with a different value', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'field', path: 'error', operator: 'neq', expected: 'boom' }]
    const body = JSON.stringify({ error: 'fizzle' })
    expect(evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: body })[0].pass).toBe(true)
  })

  it('field neq fails when the key exists with the forbidden value', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'field', path: 'error', operator: 'neq', expected: 'boom' }]
    const body = JSON.stringify({ error: 'boom' })
    expect(evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: body })[0].pass).toBe(false)
  })

  it('field assertion fails closed when the response body is not valid JSON', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'field', path: 'data.id', operator: 'exists' }]
    const result = evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: 'not json' })
    expect(result[0].pass).toBe(false)
  })

  // ── arrayLength ──────────────────────────────────────────────────────────

  it('arrayLength lte passes when the array is within bounds', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'arrayLength', path: 'data.items', operator: 'lte', expected: 10 }]
    const body = JSON.stringify({ data: { items: [1, 2, 3] } })
    expect(evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: body })[0].pass).toBe(true)
  })

  it('arrayLength gte fails when the array is shorter than expected', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'arrayLength', path: 'data.items', operator: 'gte', expected: 10 }]
    const body = JSON.stringify({ data: { items: [1, 2, 3] } })
    expect(evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: body })[0].pass).toBe(false)
  })

  it('arrayLength fails when the target path is not an array', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'arrayLength', path: 'data.items', operator: 'eq', expected: 0 }]
    const body = JSON.stringify({ data: { items: 'not-an-array' } })
    expect(evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: body })[0].pass).toBe(false)
  })

  // ── schema ───────────────────────────────────────────────────────────────

  it('schema assertion passes when the body matches the resource field list', () => {
    const fields = [field({ name: 'id', type: 'string' }), field({ name: 'count', type: 'integer' })]
    const contracts = new Map([['resource-1', { rootFields: fields, fieldsByResourceId: new Map() }]])
    const assertions: PerThreadAssertion[] = [{ type: 'schema', resourceId: 'resource-1' }]
    const body = JSON.stringify({ id: 'abc', count: 3 })
    const result = evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: body }, contracts)
    expect(result[0].pass).toBe(true)
  })

  it('schema assertion fails when the body violates the resource field list', () => {
    const fields = [field({ name: 'id', type: 'string' }), field({ name: 'count', type: 'integer' })]
    const contracts = new Map([['resource-1', { rootFields: fields, fieldsByResourceId: new Map() }]])
    const assertions: PerThreadAssertion[] = [{ type: 'schema', resourceId: 'resource-1' }]
    const body = JSON.stringify({ id: 'abc' })
    const result = evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: body }, contracts)
    expect(result[0].pass).toBe(false)
  })

  it('schema assertion fails when the referenced resource fields were never resolved', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'schema', resourceId: 'resource-unknown' }]
    const body = JSON.stringify({ id: 'abc' })
    const result = evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: body })
    expect(result[0].pass).toBe(false)
    expect(result[0].label).toBe('Expected response to match its linked contract schema — contract not loaded')
  })

  describe('against an endpoint response root (ADR 030)', () => {
    const resourceFields = [field({ name: 'id', type: 'string' })]
    const extraFields = [field({ name: 'message', type: 'string', fieldable_type: 'endpoint' })]
    const assertions: PerThreadAssertion[] = [{ type: 'schema', resourceId: 'resource-1' }]

    function contractsFor(shape: 'single' | 'list' | 'paginated', wrapped: boolean) {
      const endpoint = { resource_id: 'resource-1', response_shape: shape, response_wrapped: wrapped }
      return new Map([
        [
          'resource-1',
          {
            rootFields: buildResponseRoot(endpoint, resourceFields, extraFields) ?? [],
            fieldsByResourceId: withBuiltinFieldLists(new Map([['resource-1', resourceFields]])),
          },
        ],
      ])
    }

    function evaluate(body: unknown, shape: 'single' | 'list' | 'paginated', wrapped: boolean) {
      return evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: JSON.stringify(body) }, contractsFor(shape, wrapped))[0]
    }

    it('passes a single Resource under data with the extra field beside it', () => {
      expect(evaluate({ data: { id: 'abc' }, message: 'ok' }, 'single', true).pass).toBe(true)
    })

    it('fails a Resource under data whose own field breaks the contract', () => {
      expect(evaluate({ data: { id: 1 }, message: 'ok' }, 'single', true).pass).toBe(false)
    })

    it('fails a body under data that is missing a required extra field', () => {
      expect(evaluate({ data: { id: 'abc' } }, 'single', true).pass).toBe(false)
    })

    it('fails a bare Resource when the endpoint returns it under data', () => {
      expect(evaluate({ id: 'abc', message: 'ok' }, 'single', true).pass).toBe(false)
    })

    it('passes a paginated list with links and meta', () => {
      const body = {
        data: [{ id: 'a' }, { id: 'b' }],
        links: { first: 'f', last: 'l', prev: null, next: null },
        meta: { current_page: 1, from: 1, last_page: 1, links: [], path: 'p', per_page: 15, to: 2, total: 2 },
        message: 'ok',
      }
      expect(evaluate(body, 'paginated', true).pass).toBe(true)
    })

    it('fails a paginated list without meta', () => {
      expect(evaluate({ data: [], links: { first: 'f', last: 'l', prev: null, next: null }, message: 'ok' }, 'paginated', true).pass).toBe(false)
    })

    it('checks every item of a bare list against the Resource', () => {
      expect(evaluate([{ id: 'a' }, { id: 'b' }], 'list', false).pass).toBe(true)
      expect(evaluate([{ id: 'a' }, { id: 2 }], 'list', false).pass).toBe(false)
    })
  })

  // ── result vocabulary (2026-08-20 UX audit P2-8) ────────────────────────────

  it('phrases a status assertion result in authoring vocabulary, not rule syntax', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'status', operator: 'eq', expected: 201 }]
    const result = evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: null })
    expect(result[0].label).toBe('Expected status to be 201 — got 200')
  })

  it('phrases a field eq assertion result in authoring vocabulary', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'field', path: 'status', operator: 'eq', expected: 'ok' }]
    const body = JSON.stringify({ status: 'fail' })
    const result = evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: body })
    expect(result[0].label).toBe('Expected status to equal "ok" — got "fail"')
  })

  it('phrases an arrayLength assertion result in authoring vocabulary', () => {
    const assertions: PerThreadAssertion[] = [{ type: 'arrayLength', path: 'data.items', operator: 'gte', expected: 10 }]
    const body = JSON.stringify({ data: { items: [1, 2, 3] } })
    const result = evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: body })
    expect(result[0].label).toBe('Expected data.items to have at least 10 items — got 3')
  })

  it('evaluates multiple assertions independently in order', () => {
    const assertions: PerThreadAssertion[] = [
      { type: 'status', operator: 'eq', expected: 200 },
      { type: 'status', operator: 'eq', expected: 999 },
    ]
    const result = evaluatePerThreadAssertions(assertions, { responseStatus: 200, responseBody: null })
    expect(result.map((r) => r.pass)).toEqual([true, false])
  })
})

describe('evaluateBatchAssertions', () => {
  it('returns an empty array when no batch assertions are configured', () => {
    expect(evaluateBatchAssertions(undefined, [])).toEqual([])
    expect(evaluateBatchAssertions([], [{ responseStatus: 200 }])).toEqual([])
  })

  it('statusDistribution passes when the coupon-race split matches exactly (1 success, 49 rejected)', () => {
    const assertions: BatchAssertion[] = [
      {
        type: 'statusDistribution',
        rules: [
          { status: 201, count: { operator: 'eq', expected: 1 } },
          { status: 422, count: { operator: 'eq', expected: 49 } },
        ],
      },
    ]
    const threads = [
      { responseStatus: 201 },
      ...Array.from({ length: 49 }, () => ({ responseStatus: 422 })),
    ]
    const result = evaluateBatchAssertions(assertions, threads)
    expect(result.every((r) => r.pass)).toBe(true)
  })

  it('statusDistribution fails a rule when more threads succeed than expected (race condition detected)', () => {
    const assertions: BatchAssertion[] = [
      {
        type: 'statusDistribution',
        rules: [
          { status: 201, count: { operator: 'eq', expected: 1 } },
          { status: 422, count: { operator: 'eq', expected: 49 } },
        ],
      },
    ]
    const threads = [
      { responseStatus: 201 },
      { responseStatus: 201 },
      { responseStatus: 201 },
      ...Array.from({ length: 47 }, () => ({ responseStatus: 422 })),
    ]
    const result = evaluateBatchAssertions(assertions, threads)
    expect(result[0].pass).toBe(false)
    expect(result[1].pass).toBe(false)
  })

  it('statusDistribution lte/gte operators bound the count correctly', () => {
    const assertions: BatchAssertion[] = [
      {
        type: 'statusDistribution',
        rules: [{ status: 429, count: { operator: 'lte', expected: 5 } }],
      },
    ]
    const okThreads = Array.from({ length: 5 }, () => ({ responseStatus: 429 }))
    const tooMany = Array.from({ length: 6 }, () => ({ responseStatus: 429 }))
    expect(evaluateBatchAssertions(assertions, okThreads)[0].pass).toBe(true)
    expect(evaluateBatchAssertions(assertions, tooMany)[0].pass).toBe(false)
  })

  it('phrases a statusDistribution result in authoring vocabulary, not rule syntax (2026-08-20 UX audit P2-8)', () => {
    const assertions: BatchAssertion[] = [
      {
        type: 'statusDistribution',
        rules: [{ status: 201, count: { operator: 'gte', expected: 1 } }],
      },
    ]
    const result = evaluateBatchAssertions(assertions, [{ responseStatus: 422 }])
    expect(result[0].label).toBe('Expected at least 1 response with status 201 — got 0')
  })

  it('evaluates independent rules within the same statusDistribution assertion separately', () => {
    const assertions: BatchAssertion[] = [
      {
        type: 'statusDistribution',
        rules: [
          { status: 201, count: { operator: 'eq', expected: 1 } },
          { status: 422, count: { operator: 'eq', expected: 999 } },
        ],
      },
    ]
    const threads = [{ responseStatus: 201 }, { responseStatus: 422 }]
    const result = evaluateBatchAssertions(assertions, threads)
    expect(result[0].pass).toBe(true)
    expect(result[1].pass).toBe(false)
  })
})

describe('summarizeStepRules (WF-05)', () => {
  it('phrases every per-thread rule kind in the editor\'s words', () => {
    const summary = summarizeStepRules(
      {
        perThread: [
          { type: 'status', operator: 'eq', expected: 200 },
          { type: 'status', operator: 'neq', expected: 500 },
          { type: 'field', path: 'data.id', operator: 'exists' },
          { type: 'field', path: 'data.state', operator: 'eq', expected: 'redeemed' },
          { type: 'field', path: 'data.code', operator: 'neq', expected: 'X' },
          { type: 'arrayLength', path: 'data.items', operator: 'gte', expected: 1 },
          { type: 'schema', resourceId: 'res-1' },
          { type: 'schema', resourceId: 'res-gone' },
        ],
      },
      1,
      (id) => (id === 'res-1' ? 'Coupon' : undefined),
    )
    expect(summary.eachThread).toEqual([
      'status is 200',
      'status is not 500',
      'data.id exists',
      'data.state equals "redeemed"',
      'data.code doesn\'t equal "X"',
      'data.items has at least 1 item',
      'matches the Coupon schema',
      'matches its linked schema',
    ])
  })

  it('phrases batch rules as counts of responses by status', () => {
    const summary = summarizeStepRules(
      {
        batch: [
          {
            type: 'statusDistribution',
            rules: [
              { status: 200, count: { operator: 'eq', expected: 1 } },
              { status: 409, count: { operator: 'lte', expected: 4 } },
            ],
          },
        ],
      },
      5,
    )
    expect(summary.wholeBatch).toEqual(['exactly 1 response with status 200', 'at most 4 responses with status 409'])
    expect(summary.unguardedRace).toBe(false)
  })

  it('flags a multi-thread step with no batch rule, and never a single-thread one', () => {
    const perThreadOnly = { perThread: [{ type: 'status' as const, operator: 'eq' as const, expected: 200 }] }
    expect(summarizeStepRules(perThreadOnly, 5).unguardedRace).toBe(true)
    expect(summarizeStepRules(null, 5).unguardedRace).toBe(true)
    expect(summarizeStepRules(perThreadOnly, 1).unguardedRace).toBe(false)
  })
})
