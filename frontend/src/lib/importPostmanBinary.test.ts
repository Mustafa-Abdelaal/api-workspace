import { describe, it, expect } from 'vitest'
import { buildImportPlan } from './importPostman'
import { parseBinaryBody } from './multipartBody'

// ── Fixtures ──────────────────────────────────────────────────────────────────

const V21_SCHEMA = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'

function makeCollection(overrides: Record<string, unknown> = {}) {
  return {
    info: { name: 'My API', schema: V21_SCHEMA },
    item: [],
    ...overrides,
  }
}

function fileCollection(src?: string) {
  return makeCollection({
    item: [{
      name: 'Import catalog',
      request: {
        method: 'POST',
        url: { raw: '/import' },
        body: { mode: 'file', file: src === undefined ? {} : { src } },
      },
    }],
  })
}

// ── Postman `file` body → Binary (UX-binary-body-import-curl) ─────────────────

describe('importPostman — Postman file body imports as Binary', () => {
  it('imports a file body as a Binary body naming the file (base name only)', () => {
    const plan = buildImportPlan(fileCollection('/Users/me/books.csv'), null)
    const endpoint = plan.endpoints[0]
    expect(endpoint.bodyMode).toBe('binary')
    expect(endpoint.body).toBe('{"file_name":"books.csv"}')
    expect(parseBinaryBody(endpoint.body).fileName).toBe('books.csv')
  })

  it('takes the base name of a Windows path', () => {
    const plan = buildImportPlan(fileCollection('C:\\tmp\\a.bin'), null)
    const endpoint = plan.endpoints[0]
    expect(endpoint.bodyMode).toBe('binary')
    expect(endpoint.body).toBe('{"file_name":"a.bin"}')
    expect(parseBinaryBody(endpoint.body).fileName).toBe('a.bin')
  })

  it('imports a file body with no src as an empty Binary body', () => {
    const plan = buildImportPlan(fileCollection(), null)
    const endpoint = plan.endpoints[0]
    expect(endpoint.bodyMode).toBe('binary')
    expect(endpoint.body).toBeNull()
  })

  it('reports no change for an imported file body', () => {
    const plan = buildImportPlan(fileCollection('/Users/me/books.csv'), null)
    expect(plan.changes).toEqual([])
  })
})