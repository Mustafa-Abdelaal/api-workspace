import { describe, expect, it } from 'vitest'
import type { Project } from '@/types/project'
import { editableProjects, preselectProject } from './importDestination'

const project = (overrides: Partial<Project> = {}): Project => ({
  id: '01JRTEST000000PROJ0000001',
  name: 'Alpha API',
  description: null,
  base_url: null,
  default_auth_type: 'none',
  default_auth_config: null,
  is_verified: false,
  my_role: 'owner',
  my_can_edit: true,
  is_official: false,
  owner_name: 'Test User',
  member_count: 1,
  created_at: '2026-01-01T00:00:00.000000Z',
  updated_at: '2026-01-01T00:00:00.000000Z',
  ...overrides,
})

describe('editableProjects', () => {
  it('drops a project with my_can_edit false and keeps the order of the rest', () => {
    const projects = [project({ id: 'a', name: 'A', my_can_edit: true }), project({ id: 'b', name: 'B', my_can_edit: false }), project({ id: 'c', name: 'C', my_can_edit: true })]

    expect(editableProjects(projects).map((p) => p.id)).toEqual(['a', 'c'])
  })

  it('returns an empty list when nothing is editable', () => {
    expect(editableProjects([project({ id: 'a', my_can_edit: false })])).toEqual([])
  })
})

describe('preselectProject', () => {
  it('returns the id for an editable project', () => {
    expect(preselectProject('a', [project({ id: 'a', my_can_edit: true })])).toBe('a')
  })

  it("returns '' for a read-only project", () => {
    expect(preselectProject('b', [project({ id: 'b', my_can_edit: false })])).toBe('')
  })

  it("returns '' for null", () => {
    expect(preselectProject(null, [project({ id: 'a', my_can_edit: true })])).toBe('')
  })

  it('returns the id when the project list is not in the cache yet', () => {
    expect(preselectProject('a', undefined)).toBe('a')
  })
})
