import { describe, expect, it } from 'vitest'
import { computeExampleContractDrift } from './exampleContractDrift'
import type { ExampleContractSnapshot } from '@/types/example'

describe('computeExampleContractDrift (Phase 6.2 P2-7)', () => {
  it('is never stale when the snapshot is null', () => {
    expect(computeExampleContractDrift(null, [{ name: 'email', type: 'string' }], null)).toEqual({
      stale: false,
      changedFields: [],
    })
  })

  it('is not stale when nothing has changed', () => {
    const snapshot: ExampleContractSnapshot = {
      dto: [{ name: 'email', type: 'string' }],
      resource: [{ name: 'id', type: 'string' }],
    }
    const result = computeExampleContractDrift(
      snapshot,
      [{ name: 'email', type: 'string' }],
      [{ name: 'id', type: 'string' }],
    )
    expect(result).toEqual({ stale: false, changedFields: [] })
  })

  it('is not stale when neither half was ever linked, before or now', () => {
    const snapshot: ExampleContractSnapshot = { dto: null, resource: null }
    expect(computeExampleContractDrift(snapshot, null, null)).toEqual({ stale: false, changedFields: [] })
  })

  it('flags a field added to the DTO since capture', () => {
    const snapshot: ExampleContractSnapshot = { dto: [{ name: 'email', type: 'string' }], resource: null }
    const result = computeExampleContractDrift(snapshot, [
      { name: 'email', type: 'string' },
      { name: 'fixtureId', type: 'string' },
    ], null)
    expect(result.stale).toBe(true)
    expect(result.changedFields).toEqual(['dto.fixtureId (added)'])
  })

  it('flags a field removed from the Resource since capture', () => {
    const snapshot: ExampleContractSnapshot = {
      dto: null,
      resource: [{ name: 'id', type: 'string' }, { name: 'legacyField', type: 'string' }],
    }
    const result = computeExampleContractDrift(snapshot, null, [{ name: 'id', type: 'string' }])
    expect(result.stale).toBe(true)
    expect(result.changedFields).toEqual(['resource.legacyField (removed)'])
  })

  it('flags a retyped field, naming both the old and new type', () => {
    const snapshot: ExampleContractSnapshot = { dto: [{ name: 'age', type: 'string' }], resource: null }
    const result = computeExampleContractDrift(snapshot, [{ name: 'age', type: 'integer' }], null)
    expect(result.stale).toBe(true)
    expect(result.changedFields).toEqual(['dto.age (retyped: string -> integer)'])
  })

  it('flags divergence in both halves at once', () => {
    const snapshot: ExampleContractSnapshot = {
      dto: [{ name: 'email', type: 'string' }],
      resource: [{ name: 'id', type: 'string' }],
    }
    const result = computeExampleContractDrift(
      snapshot,
      [{ name: 'email', type: 'string' }, { name: 'phone', type: 'string' }],
      [],
    )
    expect(result.stale).toBe(true)
    expect(result.changedFields).toEqual(['dto.phone (added)', 'resource.id (removed)'])
  })

  it('flags divergence when a DTO is newly linked after capture (snapshot had none)', () => {
    const snapshot: ExampleContractSnapshot = { dto: null, resource: null }
    const result = computeExampleContractDrift(snapshot, [{ name: 'email', type: 'string' }], null)
    expect(result.stale).toBe(true)
    expect(result.changedFields).toEqual(['dto.email (added)'])
  })
})
