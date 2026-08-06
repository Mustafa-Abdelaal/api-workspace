import { describe, expect, it } from 'vitest'
import {
  extractRowsToRules,
  extractRulesToRows,
  extractSuggestions,
  insertExtractRuleRow,
  newStepDraft,
  reorderSteps,
  type DryRunResult,
  type ExtractRowDraft,
  type StepDraft,
} from './stepDraft'

function draftWithKey(key: string): StepDraft {
  return { ...newStepDraft(), key }
}

describe('reorderSteps', () => {
  it('moves a step earlier in the list', () => {
    const steps = [draftWithKey('a'), draftWithKey('b'), draftWithKey('c')]
    const result = reorderSteps(steps, 'c', 'a')
    expect(result.map((s) => s.key)).toEqual(['c', 'a', 'b'])
  })

  it('moves a step later in the list', () => {
    const steps = [draftWithKey('a'), draftWithKey('b'), draftWithKey('c')]
    const result = reorderSteps(steps, 'a', 'c')
    expect(result.map((s) => s.key)).toEqual(['b', 'c', 'a'])
  })

  it('is a no-op when the active and over keys are the same', () => {
    const steps = [draftWithKey('a'), draftWithKey('b')]
    const result = reorderSteps(steps, 'a', 'a')
    expect(result).toBe(steps)
  })

  it('is a no-op when the active key does not exist', () => {
    const steps = [draftWithKey('a'), draftWithKey('b')]
    const result = reorderSteps(steps, 'missing', 'b')
    expect(result).toBe(steps)
  })

  it('is a no-op when the over key does not exist', () => {
    const steps = [draftWithKey('a'), draftWithKey('b')]
    const result = reorderSteps(steps, 'a', 'missing')
    expect(result).toBe(steps)
  })
})

describe('extractSuggestions', () => {
  it('returns flattened jsonPath suggestions from a successful dry run body', () => {
    const dryRun: DryRunResult = { status: 'done', responseBody: '{"data":{"token":"abc"}}' }
    expect(extractSuggestions(dryRun)).toEqual([{ path: 'data.token', value: 'abc' }])
  })

  it('returns an empty array when no dry run has happened yet', () => {
    expect(extractSuggestions(undefined)).toEqual([])
  })

  it('returns an empty array while a dry run is still in flight', () => {
    expect(extractSuggestions({ status: 'sending' })).toEqual([])
  })

  it('returns an empty array when the dry run errored', () => {
    expect(extractSuggestions({ status: 'error', error: 'Network Error' })).toEqual([])
  })

  it('returns an empty array when the response body is not valid JSON', () => {
    expect(extractSuggestions({ status: 'done', responseBody: 'not json' })).toEqual([])
  })

  it('returns an empty array when a successful dry run has no response body', () => {
    expect(extractSuggestions({ status: 'done' })).toEqual([])
  })
})

describe('insertExtractRuleRow', () => {
  it('appends a row to an empty list', () => {
    const result = insertExtractRuleRow([], 'data.token')
    expect(result).toEqual([expect.objectContaining({ jsonPath: 'data.token', variableKey: 'token', scope: 'env' })])
  })

  it('appends to an existing row list', () => {
    const existing: ExtractRowDraft[] = [{ id: '1', jsonPath: 'data.id', variableKey: 'fixtureId', scope: 'env' }]
    const result = insertExtractRuleRow(existing, 'data.token')
    expect(result).toEqual([
      existing[0],
      expect.objectContaining({ jsonPath: 'data.token', variableKey: 'token', scope: 'env' }),
    ])
  })

  it('derives the variableKey from the last path segment', () => {
    const result = insertExtractRuleRow([], 'data.user.email')
    expect(result).toEqual([expect.objectContaining({ jsonPath: 'data.user.email', variableKey: 'email' })])
  })

  it('does not duplicate a row already present for the same jsonPath', () => {
    const existing: ExtractRowDraft[] = [{ id: '1', jsonPath: 'data.token', variableKey: 'token', scope: 'env' }]
    const result = insertExtractRuleRow(existing, 'data.token')
    expect(result).toBe(existing)
  })

  it('is a no-op for a blank or whitespace-only path', () => {
    const existing: ExtractRowDraft[] = []
    expect(insertExtractRuleRow(existing, '')).toBe(existing)
    expect(insertExtractRuleRow(existing, '   ')).toBe(existing)
  })
})

describe('extractRulesToRows', () => {
  it('returns an empty array for null/undefined rules', () => {
    expect(extractRulesToRows(null)).toEqual([])
    expect(extractRulesToRows(undefined)).toEqual([])
  })

  it('maps each rule to a row, defaulting a missing scope to env', () => {
    const rows = extractRulesToRows([
      { jsonPath: 'data.token', variableKey: 'authToken' },
      { jsonPath: 'data.id', variableKey: 'fixtureId', scope: 'project' },
    ])
    expect(rows).toEqual([
      expect.objectContaining({ jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' }),
      expect.objectContaining({ jsonPath: 'data.id', variableKey: 'fixtureId', scope: 'project' }),
    ])
  })
})

describe('extractRowsToRules', () => {
  it('returns null for an empty row list', () => {
    expect(extractRowsToRules([])).toBeNull()
  })

  it('converts rows to rules, trimming whitespace', () => {
    const rows: ExtractRowDraft[] = [{ id: '1', jsonPath: '  data.token  ', variableKey: ' authToken ', scope: 'env' }]
    expect(extractRowsToRules(rows)).toEqual([{ jsonPath: 'data.token', variableKey: 'authToken', scope: 'env' }])
  })

  it('drops rows with a blank jsonPath or variableKey', () => {
    const rows: ExtractRowDraft[] = [
      { id: '1', jsonPath: '', variableKey: 'authToken', scope: 'env' },
      { id: '2', jsonPath: 'data.token', variableKey: '  ', scope: 'env' },
      { id: '3', jsonPath: 'data.id', variableKey: 'fixtureId', scope: 'project' },
    ]
    expect(extractRowsToRules(rows)).toEqual([{ jsonPath: 'data.id', variableKey: 'fixtureId', scope: 'project' }])
  })

  it('returns null when every row is dropped', () => {
    const rows: ExtractRowDraft[] = [{ id: '1', jsonPath: '', variableKey: '', scope: 'env' }]
    expect(extractRowsToRules(rows)).toBeNull()
  })
})
