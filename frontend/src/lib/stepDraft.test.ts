import { describe, expect, it } from 'vitest'
import {
  applyScenarioSuiteTemplate,
  assertionRowsToConfig,
  assertionRowsToText,
  assertionsConfigToRows,
  assertionsTextToRows,
  bodyRowsForForm,
  bodyRowsToText,
  bodyTextToRows,
  defaultForm,
  extractRowsToRules,
  hasUnsavedSuiteChanges,
  isUntouchedNewSuite,
  buildSuitePayload,
  extractRulesToRows,
  extractSuggestions,
  insertExtractRuleRow,
  newStepDraft,
  parseJsonField,
  reorderSteps,
  stepEndpointDivergence,
  resolvedStepUrl,
  frozenStepHost,
  unfreezeStepUrl,
  stepRequestBody,
  stepRequestUrl,
  stepVariableSuggestions,
  splitStepUrl,
  workflowVariableNames,
  bodyTextNeedsRaw,
  emptyRequiredBodyFields,
  type BatchRuleRowDraft,
  type DryRunResult,
  type ExtractRowDraft,
  type PerThreadRowDraft,
  type StepDraft,
} from './stepDraft'
import type { Endpoint } from '@/types/endpoint'
import type { ScenarioSuite } from '@/types/scenario'

function endpoint(overrides: Partial<Endpoint> = {}): Endpoint {
  return {
    id: 'ep-1',
    project_id: 'proj-1',
    folder_id: null,
    resource_id: null,
    request_schema_id: null,
    response_shape: 'single',
    response_wrapped: true,
    order: 0,
    method: 'GET',
    path: '/users',
    name: null,
    description: null,
    auth_type: 'bearer',
    auth_config: null,
    query_params: null,
    headers: null,
    body: null,
    body_mode: null,
    path_params: null,
    is_local: false,
    source: null,
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

function draftWithKey(key: string): StepDraft {
  return { ...newStepDraft(), key }
}

describe('newStepDraft', () => {
  it('starts Body and Assertions in Form', () => {
    const draft = newStepDraft()
    expect(draft.bodyMode).toBe('form')
    expect(draft.assertionsMode).toBe('form')
  })

  it('defaults blocking to true (Phase 6.2 P1-11)', () => {
    const draft = newStepDraft()
    expect(draft.blocking).toBe(true)
  })

  it('runs a new step by default (UX-workflow-postman-runner-parity)', () => {
    expect(newStepDraft().enabled).toBe(true)
  })
})

describe('bodyTextToRows', () => {
  it('returns an empty array for blank text', () => {
    expect(bodyTextToRows('')).toEqual([])
    expect(bodyTextToRows('   ')).toEqual([])
  })

  it('converts a flat JSON object into rows', () => {
    const rows = bodyTextToRows('{"code":"SAVE10","amount":10}')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ key: 'code', value: 'SAVE10', enabled: true })
    expect(rows[1]).toMatchObject({ key: 'amount', value: '10', enabled: true })
  })

  it('returns an empty array for invalid JSON', () => {
    expect(bodyTextToRows('{not valid')).toEqual([])
  })

  it('returns an empty array for a non-object JSON value (e.g. an array)', () => {
    expect(bodyTextToRows('[1,2,3]')).toEqual([])
  })
})

describe('bodyRowsForForm', () => {
  const rows = [{ id: 'r1', key: 'code', value: 'SAVE10', enabled: true }]
  const rowsText = bodyRowsToText(rows)

  it('seeds rows from the text when there are none', () => {
    expect(bodyRowsForForm('raw', '{"a":1}', [])).toMatchObject([{ key: 'a', value: '1', literal: true }])
  })

  it('keeps the rows when the text is what they serialize to', () => {
    expect(bodyRowsForForm('raw', rowsText, rows)).toBe(rows)
  })

  it('re-reads the rows when the text was edited in Raw', () => {
    expect(bodyRowsForForm('raw', '{"code":"X"}', rows)).toMatchObject([{ key: 'code', value: 'X' }])
  })

  it('keeps the rows when the edited text is not a JSON object', () => {
    expect(bodyRowsForForm('raw', '[1,2]', rows)).toBe(rows)
    expect(bodyRowsForForm('raw', '{broken', rows)).toBe(rows)
  })

  it('keeps the rows when they serialize to nothing (all disabled)', () => {
    const disabled = [{ ...rows[0], enabled: false }]
    expect(bodyRowsForForm('raw', '{"old":1}', disabled)).toBe(disabled)
  })

  it('keeps the rows when already in Form mode', () => {
    expect(bodyRowsForForm('form', '{"other":1}', rows)).toBe(rows)
  })
})

describe('parseJsonField (2026-08-17 audit F-O4 — array bodies)', () => {
  it('accepts a flat JSON object', () => {
    expect(parseJsonField('{"code":"SAVE10"}', 'Body')).toEqual({ code: 'SAVE10' })
  })

  it('accepts a JSON array (a bulk endpoint\'s body)', () => {
    expect(parseJsonField('[{"sku":"A1"},{"sku":"B2"}]', 'Body')).toEqual([{ sku: 'A1' }, { sku: 'B2' }])
  })

  it('returns null for blank text', () => {
    expect(parseJsonField('', 'Body')).toBeNull()
  })

  it('returns undefined for invalid JSON', () => {
    expect(parseJsonField('{not valid', 'Body')).toBeUndefined()
  })

  it('returns undefined for a non-object, non-array JSON value', () => {
    expect(parseJsonField('"just a string"', 'Body')).toBeUndefined()
    expect(parseJsonField('42', 'Body')).toBeUndefined()
  })
})

describe('defaultForm — array step body forces raw mode (2026-08-17 audit F-O4)', () => {
  function suiteWithBody(body: unknown): ScenarioSuite {
    return {
      id: 'suite-1',
      project_id: 'proj-1',
      created_by: 'user-1',
      name: 'Bulk Suite',
      description: null,
      thread_count: 1,
      delay_ms: 0,
      steps: [
        {
          id: 'step-1',
          scenario_suite_id: 'suite-1',
          path_params: null,
          endpoint_id: null,
          sort_order: 0,
          label: 'Bulk Create',
          method: 'POST',
          url: 'https://api.example.com/orders/bulk',
          headers: null,
          body: body as never,
          assertions: null,
          extract: null,
          thread_count: null,
          delay_ms: null,
          auth_type: null,
          auth_config: null,
          blocking: true,
          enabled: true,
          auth_login_id: null,
          endpoint_private_to: null,
          detached_from: null,
          detached_dismissed_by_name: null,
          detached_dismissed_at: null,
          created_at: '',
          updated_at: '',
        },
      ],
      created_at: '',
      updated_at: '',
    }
  }

  it('seeds bodyMode as raw when the loaded step body is an array', () => {
    const form = defaultForm(suiteWithBody([{ sku: 'A1' }, { sku: 'B2' }]))
    expect(form.steps[0].bodyMode).toBe('raw')
    expect(form.steps[0].bodyText).toBe(JSON.stringify([{ sku: 'A1' }, { sku: 'B2' }], null, 2))
  })

  it('seeds bodyMode as raw when the loaded step body is an empty object, so a re-save keeps it', () => {
    const form = defaultForm(suiteWithBody({}))
    expect(form.steps[0].bodyMode).toBe('raw')
    expect(form.steps[0].bodyText).toBe('{}')
  })

  it('still seeds bodyMode as form when the loaded step body is a flat object', () => {
    const form = defaultForm(suiteWithBody({ code: 'SAVE10' }))
    expect(form.steps[0].bodyMode).toBe('form')
  })

  it('opens a step body with numbers, true/false, lists and nested objects in Form and keeps their types', () => {
    const body = { code: 'SAVE10', qty: 2, vip: true, tags: ['a'], address: { city: 'Cairo' } }
    const step = defaultForm(suiteWithBody(body)).steps[0]
    expect(step.bodyMode).toBe('form')
    expect(JSON.parse(bodyRowsToText(step.bodyRows))).toEqual(body)
  })
})

describe('bodyRowsToText', () => {
  it('returns an empty string when there are no enabled rows', () => {
    expect(bodyRowsToText([])).toBe('')
    expect(bodyRowsToText([{ id: '1', key: 'code', value: 'SAVE10', enabled: false }])).toBe('')
  })

  it('drops rows with a blank key', () => {
    expect(bodyRowsToText([{ id: '1', key: '  ', value: 'x', enabled: true }])).toBe('')
  })

  it('serializes enabled, keyed rows to pretty-printed JSON', () => {
    const text = bodyRowsToText([
      { id: '1', key: 'code', value: 'SAVE10', enabled: true },
      { id: '2', key: 'stale', value: 'ignored', enabled: false },
    ])
    expect(text).toBe(JSON.stringify({ code: 'SAVE10' }, null, 2))
  })

  it('sends a typed row as its type and a text row as text', () => {
    const text = bodyRowsToText([
      { id: '1', key: 'qty', value: '2', enabled: true, literal: true },
      { id: '2', key: 'zip', value: '2', enabled: true },
    ])
    expect(JSON.parse(text)).toEqual({ qty: 2, zip: '2' })
  })

  it('round-trips through bodyTextToRows', () => {
    const original = '{"code":"SAVE10"}'
    const rows = bodyTextToRows(original)
    expect(JSON.parse(bodyRowsToText(rows))).toEqual(JSON.parse(original))
  })
})

function statusRow(overrides: Partial<PerThreadRowDraft> = {}): PerThreadRowDraft {
  return { id: '1', type: 'status', operator: 'eq', path: '', expected: '201', resourceId: '', ...overrides }
}

describe('assertionRowsToConfig', () => {
  it('returns null when there is nothing usable', () => {
    expect(assertionRowsToConfig([], [])).toBeNull()
  })

  it('builds a status assertion', () => {
    expect(assertionRowsToConfig([statusRow()], [])).toEqual({
      perThread: [{ type: 'status', operator: 'eq', expected: 201 }],
    })
  })

  it('drops a status row with a non-numeric or blank expected value', () => {
    expect(assertionRowsToConfig([statusRow({ expected: '' })], [])).toBeNull()
    expect(assertionRowsToConfig([statusRow({ expected: 'not-a-number' })], [])).toBeNull()
  })

  it('builds a field assertion, coercing JSON-parseable expected values', () => {
    const row = statusRow({ type: 'field', operator: 'eq', path: 'data.active', expected: 'true' })
    expect(assertionRowsToConfig([row], [])).toEqual({
      perThread: [{ type: 'field', path: 'data.active', operator: 'eq', expected: true }],
    })
  })

  it('keeps a non-JSON field expected value as a plain string', () => {
    const row = statusRow({ type: 'field', operator: 'eq', path: 'data.status', expected: 'active' })
    expect(assertionRowsToConfig([row], [])).toEqual({
      perThread: [{ type: 'field', path: 'data.status', operator: 'eq', expected: 'active' }],
    })
  })

  it('omits expected entirely for the "exists" field operator', () => {
    const row = statusRow({ type: 'field', operator: 'exists', path: 'data.id', expected: 'ignored' })
    expect(assertionRowsToConfig([row], [])).toEqual({
      perThread: [{ type: 'field', path: 'data.id', operator: 'exists' }],
    })
  })

  it('drops a field row with a blank path', () => {
    expect(assertionRowsToConfig([statusRow({ type: 'field', path: '', operator: 'eq', expected: '1' })], [])).toBeNull()
  })

  it('builds an arrayLength assertion', () => {
    const row = statusRow({ type: 'arrayLength', path: 'data.items', operator: 'lte', expected: '10' })
    expect(assertionRowsToConfig([row], [])).toEqual({
      perThread: [{ type: 'arrayLength', path: 'data.items', operator: 'lte', expected: 10 }],
    })
  })

  it('builds a schema assertion', () => {
    const row = statusRow({ type: 'schema', resourceId: 'res-1' })
    expect(assertionRowsToConfig([row], [])).toEqual({
      perThread: [{ type: 'schema', resourceId: 'res-1' }],
    })
  })

  it('drops a schema row with no resource selected', () => {
    expect(assertionRowsToConfig([statusRow({ type: 'schema', resourceId: '' })], [])).toBeNull()
  })

  it('builds a batch statusDistribution assertion from batch rows', () => {
    const batch: BatchRuleRowDraft[] = [
      { id: 'b1', status: '201', operator: 'eq', expected: '1' },
      { id: 'b2', status: '409', operator: 'eq', expected: '49' },
    ]
    expect(assertionRowsToConfig([], batch)).toEqual({
      batch: [{
        type: 'statusDistribution',
        rules: [
          { status: 201, count: { operator: 'eq', expected: 1 } },
          { status: 409, count: { operator: 'eq', expected: 49 } },
        ],
      }],
    })
  })

  it('drops a batch row missing a status or expected count', () => {
    const batch: BatchRuleRowDraft[] = [{ id: 'b1', status: '', operator: 'eq', expected: '1' }]
    expect(assertionRowsToConfig([], batch)).toBeNull()
  })
})

describe('assertionsConfigToRows / assertionsTextToRows round-trip', () => {
  it('returns empty rows for null/undefined config', () => {
    expect(assertionsConfigToRows(null)).toEqual({ perThread: [], batch: [] })
    expect(assertionsConfigToRows(undefined)).toEqual({ perThread: [], batch: [] })
  })

  it('round-trips a status + batch config through rows and back to the same JSON shape', () => {
    const config = {
      perThread: [{ type: 'status' as const, operator: 'eq' as const, expected: 201 }],
      batch: [{
        type: 'statusDistribution' as const,
        rules: [{ status: 201, count: { operator: 'eq' as const, expected: 1 } }],
      }],
    }
    const { perThread, batch } = assertionsConfigToRows(config)
    expect(assertionRowsToConfig(perThread, batch)).toEqual(config)
  })

  it('assertionsTextToRows returns empty rows for invalid JSON', () => {
    expect(assertionsTextToRows('{not valid')).toEqual({ perThread: [], batch: [] })
  })

  it('assertionRowsToText serializes back to the exact JSON.stringify shape used elsewhere', () => {
    const text = assertionRowsToText([statusRow()], [])
    expect(text).toBe(JSON.stringify({ perThread: [{ type: 'status', operator: 'eq', expected: 201 }] }, null, 2))
  })

  // ── String `expected` type preservation (audit F-O2) ────────────────────────
  // `expectedValueToText` used to emit strings unquoted, so opening a suite and
  // pressing Save — without touching the assertion — silently retyped a stored
  // string `"42"` into the number `42`, which strict `===` then never matches.

  it.each([
    ['numeric-looking string', '42'],
    ['zero-padded reference', '007'],
    ['boolean-looking string', 'true'],
    ['null-looking string', 'null'],
    ['zero string', '0'],
    ['array-looking string', '[1,2]'],
    ['object-looking string', '{"a":1}'],
    ['whitespace-padded string', 'abc '],
  ])('round-trips a %s field `expected` without changing its type', (_label, expected) => {
    const config = {
      perThread: [{ type: 'field' as const, path: 'data.code', operator: 'eq' as const, expected }],
    }
    const { perThread, batch } = assertionsConfigToRows(config)
    const result = assertionRowsToConfig(perThread, batch)
    expect(result).toEqual(config)
    const assertion = result?.perThread?.[0]
    expect(assertion?.type).toBe('field')
    if (assertion?.type === 'field') expect(typeof assertion.expected).toBe('string')
  })

  it('preserves an `eq ""` assertion instead of dropping its expected value', () => {
    const config = {
      perThread: [{ type: 'field' as const, path: 'data.note', operator: 'eq' as const, expected: '' }],
    }
    const { perThread, batch } = assertionsConfigToRows(config)
    expect(assertionRowsToConfig(perThread, batch)).toEqual(config)
  })

  it('leaves an unambiguous plain string unquoted in the row editor', () => {
    const config = {
      perThread: [{ type: 'field' as const, path: 'data.state', operator: 'eq' as const, expected: 'active' }],
    }
    const { perThread } = assertionsConfigToRows(config)
    expect(perThread[0].expected).toBe('active')
    expect(assertionRowsToConfig(perThread, [])).toEqual(config)
  })

  it('round-trips genuinely non-string `expected` values unchanged', () => {
    const config = {
      perThread: [
        { type: 'field' as const, path: 'a', operator: 'eq' as const, expected: 42 },
        { type: 'field' as const, path: 'b', operator: 'eq' as const, expected: true },
        { type: 'field' as const, path: 'c', operator: 'eq' as const, expected: null },
      ],
    }
    const { perThread, batch } = assertionsConfigToRows(config)
    expect(assertionRowsToConfig(perThread, batch)).toEqual(config)
  })
})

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
    // A chip-made name is typed, not picked, so it stays inside the workflow (WF-06).
    expect(result).toEqual([expect.objectContaining({ jsonPath: 'data.token', variableKey: 'token', scope: 'workflow' })])
  })

  it('appends to an existing row list', () => {
    const existing: ExtractRowDraft[] = [{ id: '1', jsonPath: 'data.id', variableKey: 'fixtureId', scope: 'env' }]
    const result = insertExtractRuleRow(existing, 'data.token')
    expect(result).toEqual([
      existing[0],
      expect.objectContaining({ jsonPath: 'data.token', variableKey: 'token', scope: 'workflow' }),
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

describe('workflowVariableNames / stepVariableSuggestions (WF-06)', () => {
  const steps: Array<{ extract: ExtractRowDraft[] }> = [
    {
      extract: [
        { id: '1', jsonPath: 'data.token', variableKey: ' authToken ', scope: 'workflow' },
        { id: '2', jsonPath: 'data.user', variableKey: 'userId', scope: 'env' },
        { id: '3', jsonPath: 'data.x', variableKey: '', scope: 'workflow' },
      ],
    },
    { extract: [{ id: '4', jsonPath: 'data.id', variableKey: 'orderId', scope: 'workflow' }] },
    { extract: [{ id: '5', jsonPath: 'data.token', variableKey: 'authToken', scope: 'workflow' }] },
  ]
  const base = [
    { key: 'authToken', value: 'env-val', scope: 'env' as const },
    { key: 'baseHost', value: 'h', scope: 'project' as const },
  ]

  it('lists the workflow-scoped names in step order, once each, skipping blank and saved-scope rules', () => {
    expect(workflowVariableNames(steps)).toEqual(['authToken', 'orderId'])
  })

  it('offers a step only the names earlier steps extract, ahead of base, which loses same-named entries', () => {
    expect(stepVariableSuggestions(steps, 0, {}, base)).toBe(base)
    expect(stepVariableSuggestions(steps, 1, { authToken: 'wf-val' }, base)).toEqual([
      { key: 'authToken', value: 'wf-val', scope: 'workflow' },
      { key: 'baseHost', value: 'h', scope: 'project' },
    ])
    expect(stepVariableSuggestions(steps, 2, {}, base)).toEqual([
      { key: 'authToken', value: '', scope: 'workflow', pendingStep: 1 },
      { key: 'orderId', value: '', scope: 'workflow', pendingStep: 2 },
      { key: 'baseHost', value: 'h', scope: 'project' },
    ])
    // A name a Send or Run has produced a value for is no longer pending, even when that value is empty.
    expect(stepVariableSuggestions(steps, 2, { authToken: '' }, base)[0]).toEqual({ key: 'authToken', value: '', scope: 'workflow' })
  })
})

describe('stepEndpointDivergence (Phase 6.2 P2-11)', () => {
  function matchingStep(): StepDraft {
    return { ...newStepDraft(), mode: 'endpoint', endpointId: 'ep-1', method: 'GET', url: '/users', authType: 'bearer' }
  }

  it('returns an empty array when there is no bound endpoint (custom-mode step)', () => {
    expect(stepEndpointDivergence(matchingStep(), undefined)).toEqual([])
  })

  it('returns an empty array when the step matches the endpoint exactly', () => {
    expect(stepEndpointDivergence(matchingStep(), endpoint())).toEqual([])
  })

  it('flags method divergence', () => {
    expect(stepEndpointDivergence(matchingStep(), endpoint({ method: 'POST' }))).toEqual(['method'])
  })

  it('flags URL divergence when the endpoint path has changed', () => {
    expect(stepEndpointDivergence(matchingStep(), endpoint({ path: '/accounts' }))).toEqual(['URL'])
  })

  it('flags auth divergence', () => {
    expect(stepEndpointDivergence(matchingStep(), endpoint({ auth_type: 'none' }))).toEqual(['auth'])
  })

  it('flags all three when everything has changed', () => {
    const diverged = stepEndpointDivergence(
      matchingStep(),
      endpoint({ method: 'POST', path: '/accounts', auth_type: 'none' }),
    )
    expect(diverged).toEqual(['method', 'URL', 'auth'])
  })

  // UX-workflow-step-host-frozen — an endpoint step stores the path; a host baked into an older
  // step is a divergence, whatever environment it came from.
  it('flags a step that carries a host in front of the endpoint path', () => {
    const step: StepDraft = { ...matchingStep(), url: 'https://api.example.com/users' }
    expect(stepEndpointDivergence(step, endpoint())).toEqual(['URL'])
  })

  it('treats an absolute-URL endpoint path as-is', () => {
    const step: StepDraft = { ...matchingStep(), url: 'https://other-service.example.com/webhook' }
    const absoluteEndpoint = endpoint({ path: 'https://other-service.example.com/webhook' })
    expect(stepEndpointDivergence(step, absoluteEndpoint)).toEqual([])
  })
})

describe('resolvedStepUrl', () => {
  const ctx = (projectBaseUrl: string, ...scopes: Array<Record<string, string>>) => ({ projectBaseUrl, scopes })

  it('puts the Base URL in front of a relative URL', () => {
    expect(resolvedStepUrl('/users?page=1', ctx('https://staging.example.com/v1'))).toBe('https://staging.example.com/v1/users?page=1')
  })

  it('leaves an absolute URL, an empty URL or a missing Base URL alone', () => {
    expect(resolvedStepUrl('https://other.example.com/x', ctx('https://staging.example.com'))).toBe('https://other.example.com/x')
    expect(resolvedStepUrl('', ctx('https://staging.example.com'))).toBe('')
    expect(resolvedStepUrl('/users', ctx(''))).toBe('/users')
  })

  // Same host decision as buildExecutionRequest: absolute after substitution keeps its own host.
  it('keeps a URL whose variable resolves to a host as written, without the Base URL', () => {
    expect(resolvedStepUrl('{{apiHost}}/users', ctx('https://api.example.com', { apiHost: 'https://svc.example.com' }))).toBe(
      '{{apiHost}}/users',
    )
  })

  it('resolves the Base URL from the scopes in priority order, a session override first', () => {
    expect(resolvedStepUrl('/users/{{id}}', ctx('https://{{env}}.example.com', { env: 'mine' }, { env: 'dev' }))).toBe(
      'https://mine.example.com/users/{{id}}',
    )
  })
})

describe('frozenStepHost / unfreezeStepUrl (UX-workflow-step-host-frozen)', () => {
  const bases = ['https://dev.example.com', 'https://dev.example.com/v1', 'https://staging.example.com']
  function frozenStep(url: string): StepDraft {
    return { ...newStepDraft(), mode: 'endpoint', endpointId: 'ep-1', method: 'GET', url, authType: 'bearer' }
  }

  it('finds the longest environment Base URL the step URL starts with', () => {
    expect(frozenStepHost(frozenStep('https://dev.example.com/v1/users'), endpoint(), bases)).toBe('https://dev.example.com/v1')
    expect(frozenStepHost(frozenStep('https://staging.example.com/users'), endpoint(), bases)).toBe('https://staging.example.com')
  })

  it('finds nothing for a path, an unknown host, a host-name prefix, a custom step or an absolute endpoint', () => {
    expect(frozenStepHost(frozenStep('/users'), endpoint(), bases)).toBeNull()
    expect(frozenStepHost(frozenStep('https://prod.example.com/users'), endpoint(), bases)).toBeNull()
    expect(frozenStepHost(frozenStep('https://dev.example.com.evil.io/users'), endpoint(), bases)).toBeNull()
    expect(frozenStepHost({ ...frozenStep('https://dev.example.com/users'), mode: 'custom' }, endpoint(), bases)).toBeNull()
    expect(frozenStepHost(frozenStep('https://dev.example.com/users'), endpoint({ path: 'https://dev.example.com/users' }), bases)).toBeNull()
  })

  it('restores the endpoint path when the step was picked from it under that host', () => {
    expect(unfreezeStepUrl('https://dev.example.com/v1/users', 'https://dev.example.com/v1', endpoint({ path: '/v1/users' }))).toBe('/v1/users')
    expect(unfreezeStepUrl('https://dev.example.com/users', 'https://dev.example.com', endpoint())).toBe('/users')
  })

  it('keeps the rest of the URL when the endpoint path has changed since', () => {
    expect(unfreezeStepUrl('https://dev.example.com/users', 'https://dev.example.com', endpoint({ path: '/accounts' }))).toBe('/users')
    expect(unfreezeStepUrl('https://dev.example.com', 'https://dev.example.com', endpoint({ path: '/accounts' }))).toBe('/')
  })
})

describe('applyScenarioSuiteTemplate', () => {
  it('"race-single-endpoint" seeds one step and a high suite thread count', () => {
    const form = applyScenarioSuiteTemplate(defaultForm(), 'race-single-endpoint')
    expect(form.name).toBe('Race a single endpoint')
    expect(form.thread_count).toBe('20')
    expect(form.steps).toHaveLength(1)
    expect(form.steps[0].mode).toBe('endpoint')
    expect(form.steps[0].endpointId).toBeNull()
    expect(form.steps[0].label).toBe('Race target')
    expect(form.steps[0].threadCountOverride).toBe('')
  })

  it('"login-setup-race" seeds a 1-thread setup step and a high-thread-count race step', () => {
    const form = applyScenarioSuiteTemplate(defaultForm(), 'login-setup-race')
    expect(form.name).toBe('Login → setup → race')
    expect(form.thread_count).toBe('1')
    expect(form.steps).toHaveLength(2)
    expect(form.steps[0].label).toBe('Setup: Login')
    expect(form.steps[0].threadCountOverride).toBe('1')
    expect(form.steps[1].label).toBe('Race: target endpoint')
    expect(form.steps[1].threadCountOverride).toBe('20')
    // Every seeded step stays in the default 'endpoint' mode — the EndpointPicker
    // is the very next thing the user interacts with, no endpoint is pre-bound.
    expect(form.steps.every((s) => s.mode === 'endpoint' && s.endpointId === null)).toBe(true)
  })

  it('does not overwrite an already-typed suite name', () => {
    const form = applyScenarioSuiteTemplate({ ...defaultForm(), name: 'My Custom Name' }, 'race-single-endpoint')
    expect(form.name).toBe('My Custom Name')
  })

  it('starts every template step in Form', () => {
    const form = applyScenarioSuiteTemplate(defaultForm(), 'login-setup-race')
    expect(form.steps.every((s) => s.bodyMode === 'form' && s.assertionsMode === 'form')).toBe(true)
  })
})


describe('hasUnsavedSuiteChanges', () => {
  const saved: ScenarioSuite = {
    id: 's1',
    project_id: 'p1',
    created_by: 'u1',
    name: 'Login race',
    description: null,
    thread_count: 3,
    delay_ms: 0,
    created_at: '',
    updated_at: '',
    steps: [
      {
        id: 'st1',
        scenario_suite_id: 's1',
        endpoint_id: null,
        label: 'Login',
        method: 'POST',
        url: 'https://api.example.com/login',
        path_params: null,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: { username: 'a', password: 'b' },
        assertions: null,
        extract: null,
        thread_count: null,
        delay_ms: null,
        blocking: true,
        auth_type: null,
        auth_config: null,
        sort_order: 0,
      },
    ],
  } as unknown as ScenarioSuite

  it('is false for an untouched workflow, even though every row id is freshly random', () => {
    expect(hasUnsavedSuiteChanges(defaultForm(saved), saved)).toBe(false)
  })

  it('is true once a real field changes, and false again when it is changed back', () => {
    const form = defaultForm(saved)
    expect(hasUnsavedSuiteChanges({ ...form, name: 'Renamed' }, saved)).toBe(true)
    expect(hasUnsavedSuiteChanges({ ...form, name: 'Login race' }, saved)).toBe(false)
  })

  it('ignores the order of keys inside a body or headers (MySQL json columns reorder them)', () => {
    const reordered: ScenarioSuite = {
      ...saved,
      steps: [
        {
          ...saved.steps[0],
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: { password: 'b', username: 'a' },
        },
      ],
    }
    expect(hasUnsavedSuiteChanges(defaultForm(reordered), saved)).toBe(false)
  })

  it('treats a Raw step body that is not valid JSON as unsaved changes', () => {
    const form = defaultForm(saved)
    form.steps[0] = { ...form.steps[0], bodyMode: 'raw', bodyText: '{ not json' }
    expect(hasUnsavedSuiteChanges(form, saved)).toBe(true)
  })

  it('treats a new workflow as unsaved once it has any content, and as clean while empty', () => {
    expect(hasUnsavedSuiteChanges(defaultForm(undefined), undefined)).toBe(false)
    expect(hasUnsavedSuiteChanges({ ...defaultForm(undefined), name: 'New' }, undefined)).toBe(true)
  })

  it('keeps a skipped step skipped through the form and back into the payload (UX-workflow-postman-runner-parity)', () => {
    const saved: ScenarioSuite = {
      id: 'suite-skip', project_id: 'proj-1', created_by: 'user-1', name: 'Skip', description: null, thread_count: 1, delay_ms: 0,
      created_at: '', updated_at: '',
      steps: [{
        id: 'step-1', scenario_suite_id: 'suite-skip', endpoint_id: null, sort_order: 0, label: 'Seed', method: 'GET',
        url: 'https://api.example.com/seed', headers: null, path_params: null, body: null, assertions: null, extract: null,
        thread_count: null, delay_ms: null, auth_type: null, auth_config: null, blocking: true, enabled: false,
        auth_login_id: null,
        endpoint_private_to: null, detached_from: null, detached_dismissed_by_name: null, detached_dismissed_at: null,
        created_at: '', updated_at: '',
      }],
    }
    const form = defaultForm(saved)
    expect(form.steps[0].enabled).toBe(false)
    const built = buildSuitePayload(form)
    expect('payload' in built && built.payload.steps?.[0].enabled).toBe(false)
  })

  it("carries a step's Run as login, saves it only for Inherit, and counts a change as unsaved (ADR 039 §7)", () => {
    const pinned: ScenarioSuite = { ...saved, steps: [{ ...saved.steps[0], auth_type: 'inherit', auth_login_id: 'login-buyer' }] }
    const form = defaultForm(pinned)
    expect(form.steps[0].authLoginId).toBe('login-buyer')
    const built = buildSuitePayload(form)
    expect('payload' in built && built.payload.steps[0].auth_login_id).toBe('login-buyer')
    expect(hasUnsavedSuiteChanges(form, pinned)).toBe(false)

    // Cleared back to the active login.
    const cleared = { ...form, steps: [{ ...form.steps[0], authLoginId: null }] }
    expect(hasUnsavedSuiteChanges(cleared, pinned)).toBe(true)
    const clearedBuilt = buildSuitePayload(cleared)
    expect('payload' in clearedBuilt && clearedBuilt.payload.steps[0].auth_login_id).toBeNull()

    // A step with its own auth sends no login, even if one was picked before.
    const ownAuth = { ...form, steps: [{ ...form.steps[0], authType: 'none' as const }] }
    const ownBuilt = buildSuitePayload(ownAuth)
    expect('payload' in ownBuilt && ownBuilt.payload.steps[0].auth_login_id).toBeNull()
  })

  it('buildSuitePayload explains an invalid Raw body instead of producing a payload', () => {
    const form = defaultForm(saved)
    form.steps[0] = { ...form.steps[0], bodyMode: 'raw', bodyText: '{ not json' }
    // The step it names, so the editor can open that step.
    expect(buildSuitePayload(form)).toEqual({ error: expect.stringContaining('Step 1'), stepKey: form.steps[0].key })
  })

  it("carries a detached step's marker and names the saved step it was (ADR 037 §6.4)", () => {
    const detached = { ...saved, steps: [{ ...saved.steps[0], detached_from: 'DELETE /v1/reasons/:id', detached_dismissed_by_name: 'Olivia', detached_dismissed_at: '2026-10-18T10:00:00.000000Z' }] }
    const form = defaultForm(detached)
    expect(form.steps[0]).toMatchObject({ detachedFrom: 'DELETE /v1/reasons/:id', detachedDismissedBy: 'Olivia', detachedDismissedAt: '2026-10-18T10:00:00.000000Z' })
    const built = buildSuitePayload(form)
    expect('payload' in built && built.payload.steps[0].id).toBe(saved.steps[0].id)
    expect(hasUnsavedSuiteChanges(form, detached)).toBe(false)

    const plain = buildSuitePayload(defaultForm(saved))
    expect('payload' in plain && 'id' in plain.payload.steps[0]).toBe(false)
  })
})

describe('step body and query params (WF-01)', () => {
  const row = (key: string, value: string, extra: Partial<StepDraft['bodyRows'][number]> = {}) => ({
    id: key,
    key,
    value,
    enabled: true,
    ...extra,
  })

  it('sends the Form rows, not whatever the Raw text last held', () => {
    const step = { ...newStepDraft(), bodyMode: 'form' as const, bodyRows: [row('keyword', 'aspirin')], bodyText: '' }
    expect(stepRequestBody(step)).toEqual({ keyword: 'aspirin' })
    expect(stepRequestBody({ ...step, bodyText: '[1, 2]' })).toEqual({ keyword: 'aspirin' })
  })

  it('sends no body from Form rows that are all disabled or unkeyed', () => {
    const step = { ...newStepDraft(), bodyRows: [row('a', '1', { enabled: false }), row('', 'x')], bodyText: '{"a":"1"}' }
    expect(stepRequestBody(step)).toBeNull()
  })

  it('sends the Raw text in Raw, a list included, and flags text that is not JSON', () => {
    const step = { ...newStepDraft(), bodyMode: 'raw' as const, bodyRows: [row('a', '1')] }
    expect(stepRequestBody({ ...step, bodyText: '[{"id": 1}]' })).toEqual([{ id: 1 }])
    expect(stepRequestBody({ ...step, bodyText: '{ nope' })).toBeUndefined()
    expect(stepRequestBody({ ...step, bodyText: '' })).toBeNull()
  })

  it('keeps a body the rows cannot hold in Raw: a list or {}, not an object or half-typed text', () => {
    expect(bodyTextNeedsRaw('[1, 2]')).toBe(true)
    expect(bodyTextNeedsRaw('{}')).toBe(true)
    expect(bodyTextNeedsRaw('{"a": 1}')).toBe(false)
    expect(bodyTextNeedsRaw('{ "a": ')).toBe(false)
    expect(bodyTextNeedsRaw('')).toBe(false)
  })

  it('lists required DTO fields the body leaves out, null, blank or as an empty list', () => {
    const fields = [
      { name: 'email', required: true },
      { name: 'password', required: true },
      { name: 'tags', required: true },
      { name: 'code', required: true },
      { name: 'note', required: false },
    ]
    expect(emptyRequiredBodyFields({ email: '  ', password: null, tags: [], code: '{{code}}' }, fields)).toEqual([
      'email',
      'password',
      'tags',
    ])
    expect(emptyRequiredBodyFields(null, fields)).toEqual(['email', 'password', 'tags', 'code'])
    expect(emptyRequiredBodyFields({ email: 'a', password: 0, tags: [1], code: false }, fields)).toEqual([])
    expect(emptyRequiredBodyFields([{ email: '' }], fields)).toEqual([])
    expect(emptyRequiredBodyFields({}, undefined)).toEqual([])
    expect(emptyRequiredBodyFields(undefined, fields)).toEqual([])
  })

  it('splits a URL query string into rows and joins it back unchanged, {{variables}} included', () => {
    const { url, queryRows } = splitStepUrl('/{{tenant}}/items/search?keyword={{term}}&only=1&flag')
    expect(url).toBe('/{{tenant}}/items/search')
    expect(queryRows.map(({ key, value }) => [key, value])).toEqual([
      ['keyword', '{{term}}'],
      ['only', '1'],
      ['flag', ''],
    ])
    expect(stepRequestUrl({ url, queryRows })).toBe('/{{tenant}}/items/search?keyword={{term}}&only=1&flag')
    expect(stepRequestUrl({ url: ' /x ', queryRows: [{ id: '1', key: ' ', value: 'dropped' }] })).toBe('/x')
    expect(splitStepUrl('/x?a=1#top')).toEqual({ url: '/x?a=1#top', queryRows: [] })
  })

  it('saves the query rows as part of the step URL, and reopens them as rows', () => {
    const form = defaultForm(undefined)
    form.name = 'Search'
    form.steps = [{ ...newStepDraft(), url: '/items/search', queryRows: [{ id: 'q', key: 'keyword', value: 'aspirin' }] }]
    const built = buildSuitePayload(form)
    expect('payload' in built && built.payload.steps[0].url).toBe('/items/search?keyword=aspirin')

    const reopened = defaultForm({
      steps: [{ ...('payload' in built ? built.payload.steps[0] : {}), id: 'st1' }],
    } as unknown as ScenarioSuite)
    expect(reopened.steps[0].url).toBe('/items/search')
    expect(reopened.steps[0].queryRows.map(({ key, value }) => [key, value])).toEqual([['keyword', 'aspirin']])
  })

  it('does not flag the URL as diverged when the endpoint path carries the query the rows now hold', () => {
    const step: StepDraft = {
      ...newStepDraft(),
      mode: 'endpoint',
      endpointId: 'ep-1',
      method: 'GET',
      url: '/users/search',
      queryRows: [{ id: 'q', key: 'keyword', value: 'x' }],
      authType: 'bearer',
    }
    expect(stepEndpointDivergence(step, endpoint({ path: '/users/search?keyword=x' }))).toEqual([])
  })
})

describe('buildSuitePayload — an empty rule row blocks Save', () => {
  function formWithRows(perThreadRows: PerThreadRowDraft[], batchRows: BatchRuleRowDraft[] = []) {
    const form = defaultForm(undefined)
    form.steps = [{ ...newStepDraft(), perThreadRows, batchRows }]
    return form
  }

  it('names the step when a Status row has no value', () => {
    const form = formWithRows([statusRow({ expected: '' })])
    expect(buildSuitePayload(form)).toEqual({ error: expect.stringContaining('Step 1'), stepKey: form.steps[0].key })
  })

  it('names the step when a Whole batch row has no count', () => {
    const form = formWithRows([], [{ id: 'b', status: '201', operator: 'eq', expected: '' }])
    expect('error' in buildSuitePayload(form)).toBe(true)
  })

  it('lets a Response field row with a path but no expected value through', () => {
    const form = formWithRows([statusRow({ type: 'field', operator: 'eq', path: 'data.id', expected: '' })])
    expect('payload' in buildSuitePayload(form)).toBe(true)
  })

  it('does not check rows while the step is in Raw mode', () => {
    const form = formWithRows([statusRow({ expected: '' })])
    form.steps[0] = { ...form.steps[0], assertionsMode: 'raw' }
    expect('payload' in buildSuitePayload(form)).toBe(true)
  })
})

describe('isUntouchedNewSuite', () => {
  it('is true for a blank draft and for a fresh template seed, false once edited', () => {
    expect(isUntouchedNewSuite(defaultForm(undefined))).toBe(true)
    const seeded = applyScenarioSuiteTemplate(defaultForm(undefined), 'race-single-endpoint')
    expect(isUntouchedNewSuite(seeded, 'race-single-endpoint')).toBe(true)
    expect(isUntouchedNewSuite(seeded)).toBe(false)
    expect(isUntouchedNewSuite({ ...seeded, name: 'Mine' }, 'race-single-endpoint')).toBe(false)
  })
})
