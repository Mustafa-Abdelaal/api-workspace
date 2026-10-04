import { describe, expect, it } from 'vitest'
import { computeExampleContractDrift, responseSnapshotOf } from './exampleContractDrift'
import type { ExampleContractSnapshot, ExampleContractSnapshotResponse } from '@/types/example'
import type { Field } from '@/types/field'

describe('computeExampleContractDrift (Phase 6.2 P2-7)', () => {
  it('is never stale when the snapshot is null', () => {
    expect(computeExampleContractDrift(null, [{ name: 'email', type: 'string' }], null, null)).toEqual({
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
      null,
    )
    expect(result).toEqual({ stale: false, changedFields: [] })
  })

  it('is not stale when neither half was ever linked, before or now', () => {
    const snapshot: ExampleContractSnapshot = { dto: null, resource: null }
    expect(computeExampleContractDrift(snapshot, null, null, null)).toEqual({ stale: false, changedFields: [] })
  })

  it('flags a field added to the DTO since capture', () => {
    const snapshot: ExampleContractSnapshot = { dto: [{ name: 'email', type: 'string' }], resource: null }
    const result = computeExampleContractDrift(snapshot, [
      { name: 'email', type: 'string' },
      { name: 'fixtureId', type: 'string' },
    ], null, null)
    expect(result.stale).toBe(true)
    expect(result.changedFields).toEqual(['dto.fixtureId (added)'])
  })

  it('flags a field removed from the Resource since capture', () => {
    const snapshot: ExampleContractSnapshot = {
      dto: null,
      resource: [{ name: 'id', type: 'string' }, { name: 'legacyField', type: 'string' }],
    }
    const result = computeExampleContractDrift(snapshot, null, [{ name: 'id', type: 'string' }], null)
    expect(result.stale).toBe(true)
    expect(result.changedFields).toEqual(['resource.legacyField (removed)'])
  })

  it('flags a retyped field, naming both the old and new type', () => {
    const snapshot: ExampleContractSnapshot = { dto: [{ name: 'age', type: 'string' }], resource: null }
    const result = computeExampleContractDrift(snapshot, [{ name: 'age', type: 'integer' }], null, null)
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
      null,
    )
    expect(result.stale).toBe(true)
    expect(result.changedFields).toEqual(['dto.phone (added)', 'resource.id (removed)'])
  })

  it('flags divergence when a DTO is newly linked after capture (snapshot had none)', () => {
    const snapshot: ExampleContractSnapshot = { dto: null, resource: null }
    const result = computeExampleContractDrift(snapshot, [{ name: 'email', type: 'string' }], null, null)
    expect(result.stale).toBe(true)
    expect(result.changedFields).toEqual(['dto.email (added)'])
  })

  // ── Response half (ADR 030) ───────────────────────────────────────────────

  describe('response shape and extra fields', () => {
    const resource = [{ name: 'id', type: 'string' }]
    const response = (overrides: Partial<ExampleContractSnapshotResponse> = {}): ExampleContractSnapshotResponse => ({
      shape: 'single',
      wrapped: true,
      extra: [{ name: 'message', type: 'string' }],
      ...overrides,
    })

    it('is not stale when the shape and extra fields are unchanged', () => {
      const snapshot: ExampleContractSnapshot = { dto: null, resource, response: response() }
      expect(computeExampleContractDrift(snapshot, null, resource, response()).stale).toBe(false)
    })

    it('flags a shape change in plain words', () => {
      const snapshot: ExampleContractSnapshot = { dto: null, resource, response: response() }
      const result = computeExampleContractDrift(snapshot, null, resource, response({ shape: 'paginated' }))
      expect(result.changedFields).toEqual(['response shape (Single object under data -> Paginated list under data)'])
    })

    it('flags the under-data flag flipping', () => {
      const snapshot: ExampleContractSnapshot = { dto: null, resource, response: response() }
      const result = computeExampleContractDrift(snapshot, null, resource, response({ wrapped: false }))
      expect(result.changedFields).toEqual(['response shape (Single object under data -> Single object, not under data)'])
    })

    it('does not flag the stored flag on a paginated list, which is always under data', () => {
      const snapshot: ExampleContractSnapshot = { dto: null, resource, response: response({ shape: 'paginated', wrapped: false }) }
      expect(computeExampleContractDrift(snapshot, null, resource, response({ shape: 'paginated', wrapped: true })).stale).toBe(false)
    })

    it('flags extra fields added, removed and retyped', () => {
      const snapshot: ExampleContractSnapshot = {
        dto: null,
        resource,
        response: response({ extra: [{ name: 'message', type: 'string' }, { name: 'legacy', type: 'string' }] }),
      }
      const result = computeExampleContractDrift(
        snapshot,
        null,
        resource,
        response({ extra: [{ name: 'message', type: 'integer' }, { name: 'total', type: 'integer' }] }),
      )
      expect(result.changedFields).toEqual([
        'response.message (retyped: string -> integer)',
        'response.legacy (removed)',
        'response.total (added)',
      ])
    })

    it('does not compare the response half of an Example captured before it existed', () => {
      const snapshot: ExampleContractSnapshot = { dto: null, resource }
      expect(computeExampleContractDrift(snapshot, null, resource, response({ shape: 'list' })).stale).toBe(false)
    })

    it('leaves a newly linked Resource to the resource half instead of reporting it twice', () => {
      const snapshot: ExampleContractSnapshot = { dto: null, resource: null, response: null }
      expect(computeExampleContractDrift(snapshot, null, resource, response()).changedFields).toEqual(['resource.id (added)'])
    })
  })
})

describe('responseSnapshotOf', () => {
  const extra = [{ name: 'message', type: 'string' } as Field]

  it('is null without a linked Resource', () => {
    expect(responseSnapshotOf({ resource_id: null, response_shape: 'single', response_wrapped: true }, extra)).toBeNull()
    expect(responseSnapshotOf(undefined, extra)).toBeNull()
  })

  it("captures the endpoint's shape, flag and extra field names and types", () => {
    expect(responseSnapshotOf({ resource_id: 'res-1', response_shape: 'list', response_wrapped: false }, extra)).toEqual({
      shape: 'list',
      wrapped: false,
      extra: [{ name: 'message', type: 'string' }],
    })
  })

  it('captures no extra fields while they are still loading', () => {
    expect(responseSnapshotOf({ resource_id: 'res-1', response_shape: 'single', response_wrapped: true }, undefined)?.extra).toEqual([])
  })
})
