import { describe, expect, it } from 'vitest'
import { parseUrlTokens, extractUrlTokens, describeUnresolvedUrl } from './urlTokens'

describe('parseUrlTokens', () => {
  it('returns a single text part for a plain URL', () => {
    expect(parseUrlTokens('https://api.example.com/tasks')).toEqual([
      { type: 'text', content: 'https://api.example.com/tasks' },
    ])
  })

  it('parses a {{var}} token as a var part', () => {
    expect(parseUrlTokens('{{baseUrl}}/tasks')).toEqual([
      { type: 'var', key: 'baseUrl' },
      { type: 'text', content: '/tasks' },
    ])
  })

  it('parses a bare {token} as a pathParam part', () => {
    expect(parseUrlTokens('/tasks/{id}')).toEqual([
      { type: 'text', content: '/tasks/' },
      { type: 'pathParam', token: 'id' },
    ])
  })

  it('parses a URL mixing a {{var}} and a bare {token}', () => {
    expect(parseUrlTokens('{{baseUrl}}/tasks/{id}')).toEqual([
      { type: 'var', key: 'baseUrl' },
      { type: 'text', content: '/tasks/' },
      { type: 'pathParam', token: 'id' },
    ])
  })

  it('parses multiple bare path params', () => {
    expect(parseUrlTokens('/projects/{projectId}/tasks/{id}')).toEqual([
      { type: 'text', content: '/projects/' },
      { type: 'pathParam', token: 'projectId' },
      { type: 'text', content: '/tasks/' },
      { type: 'pathParam', token: 'id' },
    ])
  })

  it('does not double-count a {{var}} as a pathParam when adjacent to a bare token', () => {
    const parts = parseUrlTokens('{{baseUrl}}{id}')
    expect(parts).toEqual([
      { type: 'var', key: 'baseUrl' },
      { type: 'pathParam', token: 'id' },
    ])
  })

  it('trims whitespace inside braces', () => {
    expect(parseUrlTokens('{{ baseUrl }}/{ id }')).toEqual([
      { type: 'var', key: 'baseUrl' },
      { type: 'text', content: '/' },
      { type: 'pathParam', token: 'id' },
    ])
  })
})

describe('extractUrlTokens', () => {
  it('collects vars and pathParams separately, in order', () => {
    expect(extractUrlTokens('{{baseUrl}}/projects/{projectId}/tasks/{id}')).toEqual({
      vars: ['baseUrl'],
      pathParams: ['projectId', 'id'],
    })
  })

  it('returns empty arrays for a plain URL', () => {
    expect(extractUrlTokens('https://api.example.com/tasks')).toEqual({ vars: [], pathParams: [] })
  })
})

describe('describeUnresolvedUrl', () => {
  it('returns null for a plain URL', () => {
    expect(describeUnresolvedUrl('https://api.example.com/tasks')).toBeNull()
  })

  it('names an unresolved {{var}} token', () => {
    const message = describeUnresolvedUrl('{{baseUrl}}/tasks')
    expect(message).toContain('{{baseUrl}}')
  })

  it('names multiple unresolved {{var}} tokens', () => {
    const message = describeUnresolvedUrl('{{baseUrl}}/{{version}}/tasks')
    expect(message).toContain('{{baseUrl}}')
    expect(message).toContain('{{version}}')
  })

  it('names a bare {token} path parameter and suggests {{token}} syntax', () => {
    const message = describeUnresolvedUrl('/tasks/{id}')
    expect(message).toContain('{id}')
    expect(message).toContain('{{id}}')
  })

  it('prioritizes an unresolved {{var}} message over a bare {token} when both are present', () => {
    const message = describeUnresolvedUrl('{{baseUrl}}/tasks/{id}')
    expect(message).toContain('{{baseUrl}}')
    expect(message).not.toContain('path parameter')
  })
})
