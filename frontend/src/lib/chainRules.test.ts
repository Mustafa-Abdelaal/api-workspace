import { describe, it, expect } from 'vitest'
import { chainRulesFromEndpoint, chainRulesToPayload, extractRowsOnPick } from './chainRules'

describe('chainRules', () => {
  it('round-trips saved rules through tab rows', () => {
    const saved = [{ json_path: '$.data.token', variable_key: 'token', scope: 'env' as const }]
    const rows = chainRulesFromEndpoint(saved)

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ jsonPath: '$.data.token', variableKey: 'token', scope: 'env' })
    expect(rows[0].id).toBeTruthy()
    expect(chainRulesToPayload(rows)).toEqual(saved)
  })

  it('treats a missing list as no rules', () => {
    expect(chainRulesFromEndpoint(null)).toEqual([])
    expect(chainRulesFromEndpoint(undefined)).toEqual([])
  })

  it('drops rules missing a path or a variable and trims the rest', () => {
    expect(chainRulesToPayload([
      { id: 'a', jsonPath: ' data.token ', variableKey: ' token ', scope: 'global' },
      { id: 'b', jsonPath: 'data.id', variableKey: '  ', scope: 'env' },
      { id: 'c', jsonPath: '', variableKey: 'x', scope: 'project' },
    ])).toEqual([{ json_path: 'data.token', variable_key: 'token', scope: 'global' }])
  })

  describe('extractRowsOnPick', () => {
    it('fills a step with no rows from the endpoint\'s saved rules', () => {
      const rows = extractRowsOnPick([], [
        { json_path: 'data.token', variable_key: 'token', scope: 'env' },
        { json_path: 'data.cart.id', variable_key: 'cartId', scope: 'project' },
      ])

      expect(rows).toHaveLength(2)
      expect(rows.map(({ jsonPath, variableKey, scope }) => ({ jsonPath, variableKey, scope }))).toEqual([
        { jsonPath: 'data.token', variableKey: 'token', scope: 'env' },
        { jsonPath: 'data.cart.id', variableKey: 'cartId', scope: 'project' },
      ])
      expect(rows[0].id).toBeTruthy()
      expect(rows[1].id).toBeTruthy()
      expect(rows[0].id).not.toBe(rows[1].id)
    })

    it('keeps the rows the user already has, ignoring the saved rules', () => {
      const existing = [{ id: 'typed', jsonPath: 'data.own', variableKey: 'mine', scope: 'workflow' as const }]
      expect(extractRowsOnPick(existing, [{ json_path: 'data.token', variable_key: 'token', scope: 'env' }])).toBe(existing)
    })

    it('returns no rows when the step has none and the endpoint saved none', () => {
      expect(extractRowsOnPick(undefined, null)).toEqual([])
    })

    it("replaces the previous endpoint's untouched prefill when the endpoint changes", () => {
      const previousSaved = [{ json_path: 'data.token', variable_key: 'token', scope: 'env' as const }]
      const prefilled = extractRowsOnPick(undefined, previousSaved)
      const nextSaved = [
        { json_path: 'data.id', variable_key: 'userId', scope: 'project' as const },
        { json_path: 'data.name', variable_key: 'name', scope: 'global' as const },
      ]

      const rows = extractRowsOnPick(prefilled, nextSaved, previousSaved)

      expect(rows.map(({ jsonPath, variableKey, scope }) => ({ jsonPath, variableKey, scope }))).toEqual([
        { jsonPath: 'data.id', variableKey: 'userId', scope: 'project' },
        { jsonPath: 'data.name', variableKey: 'name', scope: 'global' },
      ])
    })

    it('clears the untouched prefill when the new endpoint has no saved rules', () => {
      const previousSaved = [{ json_path: 'data.token', variable_key: 'token', scope: 'env' as const }]
      const prefilled = extractRowsOnPick(undefined, previousSaved)

      expect(extractRowsOnPick(prefilled, null, previousSaved)).toEqual([])
    })

    it('keeps rows the user edited when the endpoint changes', () => {
      const previousSaved = [{ json_path: 'data.token', variable_key: 'token', scope: 'env' as const }]
      const edited = [{ id: 'edited', jsonPath: 'data.token', variableKey: 'myToken', scope: 'workflow' as const }]

      expect(extractRowsOnPick(edited, [{ json_path: 'data.id', variable_key: 'id', scope: 'env' }], previousSaved)).toBe(edited)
    })
  })
})
