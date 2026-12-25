import { describe, expect, it } from 'vitest'
import {
  DYNAMIC_VARIABLES,
  dynamicVariableHint,
  generateDynamicValue,
  isDynamicVariable,
} from './dynamicVariables'

describe('dynamic variables', () => {
  it('lists exactly the four built-in names', () => {
    expect(DYNAMIC_VARIABLES.map((v) => v.name)).toEqual(['$guid', '$timestamp', '$randomInt', '$randomEmail'])
  })

  it('recognises a built-in name, trimmed, and nothing else', () => {
    expect(isDynamicVariable('$guid')).toBe(true)
    expect(isDynamicVariable(' $randomEmail ')).toBe(true)
    expect(isDynamicVariable('$randomName')).toBe(false)
    expect(isDynamicVariable('guid')).toBe(false)
    expect(generateDynamicValue('token')).toBeNull()
    expect(dynamicVariableHint('token')).toBeNull()
  })

  it('$guid is a UUID', () => {
    expect(generateDynamicValue('$guid')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  })

  it('$timestamp is the current Unix time in whole seconds', () => {
    const before = Math.floor(Date.now() / 1000)
    const value = generateDynamicValue('$timestamp') as string
    expect(value).toMatch(/^\d+$/)
    expect(Number(value)).toBeGreaterThanOrEqual(before)
    expect(Number(value)).toBeLessThanOrEqual(before + 2)
  })

  it('$randomInt is an integer from 0 to 1000', () => {
    for (let i = 0; i < 200; i++) {
      const value = generateDynamicValue('$randomInt') as string
      expect(value).toMatch(/^\d+$/)
      expect(Number(value)).toBeGreaterThanOrEqual(0)
      expect(Number(value)).toBeLessThanOrEqual(1000)
    }
  })

  it('$randomEmail is an address at example.com', () => {
    expect(generateDynamicValue('$randomEmail')).toMatch(/^[a-z0-9]+@example\.com$/)
  })

  it('each name has the short hint the popup shows', () => {
    expect(DYNAMIC_VARIABLES.map((v) => v.hint)).toEqual(['random UUID', 'Unix seconds', '0–1000', 'random email'])
    expect(dynamicVariableHint('$guid')).toBe('random UUID')
  })
})
