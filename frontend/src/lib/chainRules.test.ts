import { describe, it, expect } from 'vitest'
import { chainRulesFromEndpoint, chainRulesToPayload } from './chainRules'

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
})
