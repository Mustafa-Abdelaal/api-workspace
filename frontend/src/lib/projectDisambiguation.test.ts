import { describe, expect, it } from 'vitest'
import { projectHints } from './projectDisambiguation'
import type { Project } from '@/types/project'

function project(overrides: Partial<Project> = {}): Project {
  return {
    id: '01JRTEST000000PROJ0000001',
    name: 'Bookshop',
    description: null,
    base_url: null,
    default_auth_type: 'none',
    default_auth_config: null,
    my_role: 'backend',
    my_can_edit: true,
    is_official: false,
    owner_name: 'Sara Ali',
    member_count: 1,
    is_verified: false,
    created_at: '2026-01-01T00:00:00.000000Z',
    updated_at: '2026-01-01T00:00:00.000000Z',
    ...overrides,
  }
}

describe('projectHints', () => {
  it('returns an empty map when no names collide', () => {
    const projects = [
      project({ id: '1', name: 'Alpha API' }),
      project({ id: '2', name: 'Beta Service' }),
    ]
    expect(projectHints(projects)).toEqual(new Map())
  })

  it('uses the owner names when every project in the group has a different owner', () => {
    const projects = [
      project({ id: '1', name: 'Bookshop', owner_name: 'Sara Ali', description: 'Storefront' }),
      project({ id: '2', name: 'Bookshop', owner_name: 'Omar Nabil', description: 'Back office' }),
    ]
    const hints = projectHints(projects)
    expect(hints.get('1')).toBe('by Sara Ali')
    expect(hints.get('2')).toBe('by Omar Nabil')
  })

  it('says by you for your own project', () => {
    const projects = [
      project({ id: '1', name: 'Bookshop', owner_name: 'Sara Ali', my_role: 'owner' }),
      project({ id: '2', name: 'Bookshop', owner_name: 'Omar Nabil' }),
    ]
    const hints = projectHints(projects)
    expect(hints.get('1')).toBe('by you')
    expect(hints.get('2')).toBe('by Omar Nabil')
  })

  it('keeps the description hints when two same-named projects are both yours', () => {
    const projects = [
      project({ id: '1', name: 'Bookshop', my_role: 'owner', description: 'Storefront' }),
      project({ id: '2', name: 'Bookshop', my_role: 'owner', description: 'Back office' }),
    ]
    const hints = projectHints(projects)
    expect(hints.get('1')).toBe('Storefront')
    expect(hints.get('2')).toBe('Back office')
  })

  it('cuts a long owner name to 24 characters plus …', () => {
    const projects = [
      project({ id: '1', name: 'Bookshop', owner_name: 'Alexandria Montgomery-Fitzgerald' }),
      project({ id: '2', name: 'Bookshop', owner_name: 'Omar' }),
    ]
    expect(projectHints(projects).get('1')).toBe('by Alexandria Montgomery-Fi…')
  })

  it('falls back to descriptions when two projects in the group share an owner (names compared ignoring case)', () => {
    const projects = [
      project({ id: '1', name: 'Bookshop', owner_name: 'Sara Ali', description: 'Storefront' }),
      project({ id: '2', name: 'Bookshop', owner_name: 'sara ali', description: 'Back office' }),
      project({ id: '3', name: 'Bookshop', owner_name: 'Omar Nabil', description: 'Warehouse' }),
    ]
    const hints = projectHints(projects)
    expect(hints.get('1')).toBe('Storefront')
    expect(hints.get('2')).toBe('Back office')
    expect(hints.get('3')).toBe('Warehouse')
  })

  it('maps colliding projects with distinct descriptions to those descriptions', () => {
    const projects = [
      project({ id: '1', name: 'Bookshop', description: 'Storefront' }),
      project({ id: '2', name: 'Bookshop', description: 'Back office' }),
    ]
    const hints = projectHints(projects)
    expect(hints.get('1')).toBe('Storefront')
    expect(hints.get('2')).toBe('Back office')
  })

  it('collides names ignoring case and surrounding spaces', () => {
    const projects = [
      project({ id: '1', name: 'Bookshop', description: 'A' }),
      project({ id: '2', name: ' bookshop ', description: 'B' }),
    ]
    const hints = projectHints(projects)
    expect(hints.has('1')).toBe(true)
    expect(hints.has('2')).toBe(true)
  })

  it('cuts long descriptions to 24 characters plus …', () => {
    const projects = [
      project({ id: '1', name: 'Bookshop', description: 'This is a very long description indeed' }),
      project({ id: '2', name: 'Bookshop', description: 'Short' }),
    ]
    const hints = projectHints(projects)
    expect(hints.get('1')).toBe('This is a very long desc…')
    expect(hints.get('2')).toBe('Short')
  })

  it('falls back to date hints when a description is null, and differing created_at yields different hints', () => {
    const projects = [
      project({ id: '1', name: 'Bookshop', description: null, created_at: '2026-01-01T00:00:00.000000Z' }),
      project({ id: '2', name: 'Bookshop', description: 'Storefront', created_at: '2026-01-01T00:01:00.000000Z' }),
    ]
    const hints = projectHints(projects)
    expect(hints.get('1')).toBeTruthy()
    expect(hints.get('2')).toBeTruthy()
    expect(hints.get('1')).not.toBe(hints.get('2'))
  })

  it('falls back to date hints when descriptions are equal', () => {
    const projects = [
      project({ id: '1', name: 'Bookshop', description: 'Same' }),
      project({ id: '2', name: 'Bookshop', description: 'Same' }),
    ]
    const hints = projectHints(projects)
    expect(hints.get('1')).toBeTruthy()
    expect(hints.get('2')).toBeTruthy()
  })

  it('breaks same-minute date collisions with seconds, then position markers', () => {
    const projects = [
      project({ id: '1', name: 'Bookshop', description: null, created_at: '2026-01-01T00:00:00.000000Z' }),
      project({ id: '2', name: 'Bookshop', description: null, created_at: '2026-01-01T00:00:00.000000Z' }),
    ]
    const hints = projectHints(projects)
    expect(hints.get('1')).toBe('#1')
    expect(hints.get('2')).toBe('#2')
  })

  it('adds the year to date hints when projects span different years', () => {
    const projects = [
      project({ id: '1', name: 'Bookshop', description: null, created_at: '2025-06-15T12:00:00.000000Z' }),
      project({ id: '2', name: 'Bookshop', description: null, created_at: '2026-06-15T12:00:00.000000Z' }),
    ]
    const hints = projectHints(projects)
    expect(hints.get('1')).toMatch(/2025/)
    expect(hints.get('2')).toMatch(/2026/)
  })

  it('only puts colliding projects in the map — a uniquely named third project is absent', () => {
    const projects = [
      project({ id: '1', name: 'Bookshop', description: 'Storefront' }),
      project({ id: '2', name: 'Bookshop', description: 'Back office' }),
      project({ id: '3', name: 'Notes', description: 'Notes project' }),
    ]
    const hints = projectHints(projects)
    expect(hints.has('1')).toBe(true)
    expect(hints.has('2')).toBe(true)
    expect(hints.has('3')).toBe(false)
  })
})