import { describe, it, expect } from 'vitest'
import { getEligibleParentResources } from './resourceHierarchy'
import type { Resource } from '@/types/resource'

function makeResource(overrides: Partial<Resource>): Resource {
  return {
    id: 'id',
    project_id: 'proj',
    parent_id: null,
    name: 'Resource',
    description: null,
    source: null,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
    ...overrides,
  }
}

describe('getEligibleParentResources', () => {
  const root = makeResource({ id: 'root', name: 'UserResource', parent_id: null })
  const child = makeResource({ id: 'child', name: 'AdminResource', parent_id: 'root' })
  const otherRoot = makeResource({ id: 'other-root', name: 'OrderResource', parent_id: null })

  it('excludes the current resource itself', () => {
    const result = getEligibleParentResources([root, child, otherRoot], 'root')
    expect(result.map((r) => r.id)).not.toContain('root')
  })

  it('excludes resources that already have a parent set', () => {
    const result = getEligibleParentResources([root, child, otherRoot], 'other-root')
    expect(result.map((r) => r.id)).not.toContain('child')
  })

  it('includes eligible root-level resources', () => {
    const result = getEligibleParentResources([root, child, otherRoot], 'other-root')
    expect(result.map((r) => r.id)).toContain('root')
  })

  it('excludes children even when no current resource id is given (create mode)', () => {
    const result = getEligibleParentResources([root, child, otherRoot])
    expect(result.map((r) => r.id)).toEqual(['root', 'other-root'])
  })
})
