import { describe, expect, it } from 'vitest'
import { extractVariables, mergeThreadVariables, personalExtractKeys, splitExtractedByScope } from './scenarioVariables'
import type { VariableExtractionRule } from '@/types/scenario'

describe('extractVariables', () => {
  it('extracts a value from a nested JSON path into the given variable key', () => {
    const rules: VariableExtractionRule[] = [{ jsonPath: 'data.token', variableKey: 'couponToken' }]
    const result = extractVariables(rules, JSON.stringify({ data: { token: 'abc123' } }))
    expect(result).toEqual({ couponToken: 'abc123' })
  })

  it('extracts multiple rules independently', () => {
    const rules: VariableExtractionRule[] = [
      { jsonPath: 'data.token', variableKey: 'couponToken' },
      { jsonPath: 'data.id', variableKey: 'couponId' },
    ]
    const result = extractVariables(rules, JSON.stringify({ data: { token: 'abc123', id: '42' } }))
    expect(result).toEqual({ couponToken: 'abc123', couponId: '42' })
  })

  it('skips a rule whose path does not resolve', () => {
    const rules: VariableExtractionRule[] = [{ jsonPath: 'data.missing', variableKey: 'couponToken' }]
    const result = extractVariables(rules, JSON.stringify({ data: {} }))
    expect(result).toEqual({})
  })

  it('skips a rule with an empty or whitespace-only variableKey', () => {
    const rules: VariableExtractionRule[] = [
      { jsonPath: 'data.token', variableKey: '' },
      { jsonPath: 'data.token', variableKey: '   ' },
    ]
    const result = extractVariables(rules, JSON.stringify({ data: { token: 'abc123' } }))
    expect(result).toEqual({})
  })

  it('returns an empty object when the response body is not valid JSON', () => {
    const rules: VariableExtractionRule[] = [{ jsonPath: 'data.token', variableKey: 'couponToken' }]
    expect(extractVariables(rules, 'not json')).toEqual({})
  })

  it('returns an empty object when the response body is null', () => {
    const rules: VariableExtractionRule[] = [{ jsonPath: 'data.token', variableKey: 'couponToken' }]
    expect(extractVariables(rules, null)).toEqual({})
  })

  it('returns an empty object when there are no rules', () => {
    expect(extractVariables(undefined, JSON.stringify({ data: { token: 'abc123' } }))).toEqual({})
    expect(extractVariables([], JSON.stringify({ data: { token: 'abc123' } }))).toEqual({})
  })
})

describe('mergeThreadVariables', () => {
  const rules: VariableExtractionRule[] = [{ jsonPath: 'data.token', variableKey: 'couponToken' }]

  it('merges every thread contribution into a single pool', () => {
    const bodies = [
      JSON.stringify({ data: { token: 'thread-0' } }),
      JSON.stringify({ data: { token: 'thread-1' } }),
    ]
    const result = mergeThreadVariables(rules, [0, 1], bodies)
    expect(result).toEqual({ couponToken: 'thread-1' })
  })

  it('resolves key collisions deterministically by ascending threadIndex regardless of input order', () => {
    const bodies = [
      JSON.stringify({ data: { token: 'thread-0' } }),
      JSON.stringify({ data: { token: 'thread-1' } }),
      JSON.stringify({ data: { token: 'thread-2' } }),
    ]
    const ascending = mergeThreadVariables(rules, [0, 1, 2], bodies)
    const shuffled = mergeThreadVariables(rules, [2, 0, 1], bodies)
    expect(ascending).toEqual({ couponToken: 'thread-2' })
    expect(shuffled).toEqual({ couponToken: 'thread-2' })
  })

  it('skips threads whose response body is missing', () => {
    const bodies: Array<string | null> = [null, JSON.stringify({ data: { token: 'thread-1' } })]
    const result = mergeThreadVariables(rules, [0, 1], bodies)
    expect(result).toEqual({ couponToken: 'thread-1' })
  })

  it('returns an empty object when there are no rules', () => {
    expect(mergeThreadVariables(undefined, [0, 1], ['{}', '{}'])).toEqual({})
  })
})

describe('splitExtractedByScope (WF-06)', () => {
  it('keeps workflow values apart and sends the rest to the store their rule names, a missing scope being env', () => {
    const rules: VariableExtractionRule[] = [
      { jsonPath: 'data.token', variableKey: 'authToken', scope: 'workflow' },
      { jsonPath: 'data.id', variableKey: ' userId ' },
      { jsonPath: 'data.tenant', variableKey: 'tenant', scope: 'project' },
      { jsonPath: 'data.key', variableKey: 'apiKey', scope: 'global' },
      { jsonPath: 'data.missing', variableKey: 'missing', scope: 'env' },
    ]
    const extracted = { authToken: 't', userId: 'u', tenant: 'acme', apiKey: 'k' }
    expect(splitExtractedByScope(rules, extracted)).toEqual({
      workflow: { authToken: 't' },
      persisted: [
        { key: 'userId', value: 'u', scope: 'env' },
        { key: 'tenant', value: 'acme', scope: 'project' },
        { key: 'apiKey', value: 'k', scope: 'global' },
      ],
    })
  })

  it('returns nothing to write for no rules', () => {
    expect(splitExtractedByScope(null, { a: '1' })).toEqual({ workflow: {}, persisted: [] })
  })
})

describe('personalExtractKeys (WF-ANY-01)', () => {
  const steps = [
    { extract: [{ jsonPath: 'a', variableKey: 'legacy' }, { jsonPath: 'b', variableKey: 'envKey', scope: 'env' as const }] },
    { extract: [{ jsonPath: 'c', variableKey: 'projKey', scope: 'project' as const }, { jsonPath: 'd', variableKey: 'wf', scope: 'workflow' as const }] },
    { extract: [{ jsonPath: 'e', variableKey: 'mine', scope: 'global' as const }, { jsonPath: 'f', variableKey: 'baseUrl', scope: 'project' as const }] },
    { extract: null },
  ]

  it("lists every env and project rule's key for a member who may not edit the project, never baseUrl", () => {
    expect([...personalExtractKeys(steps, false, true)].sort()).toEqual(['envKey', 'legacy', 'projKey'])
  })

  it('leaves env rules out when no environment governs the run, since they write nowhere', () => {
    expect([...personalExtractKeys(steps, false, false)]).toEqual(['projKey'])
  })

  it('is empty for a member who may edit the project', () => {
    expect(personalExtractKeys(steps, true, true).size).toBe(0)
  })
})

describe('extractVariables — big whole numbers', () => {
  it('extracts an id past 2^53 with its exact digits', () => {
    const result = extractVariables([{ jsonPath: 'data.id', variableKey: 'id' }], '{"data":{"id":9007199254740993}}')
    expect(result).toEqual({ id: '9007199254740993' })
  })
})
