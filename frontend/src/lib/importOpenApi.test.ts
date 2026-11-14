import { describe, expect, it } from 'vitest'
import { originalPathsByKey, splitChangeKey, summarizeOpenApiDocument, toOpenApiImportBody } from './importOpenApi'

const SPEC = {
  openapi: '3.1.0',
  info: { title: 'ISupply RX', version: '0.0.1' },
  paths: {
    '/{tenant}/api/v1/barcodes': { get: { responses: {} }, post: { responses: {} }, parameters: [] },
    '/api/health': { head: { responses: {} }, get: { responses: {} } },
  },
  components: { schemas: { BarcodeResource: { type: 'object' } } },
}

describe('toOpenApiImportBody', () => {
  it('wraps a bare OpenAPI 3.x document as { spec }', () => {
    expect(toOpenApiImportBody(SPEC)).toEqual({ spec: SPEC })
  })

  it('unwraps the postboy:sync --output wrapper and drops its dry_run', () => {
    expect(toOpenApiImportBody({ dry_run: true, spec: SPEC })).toEqual({ spec: SPEC })
    expect(toOpenApiImportBody({ dry_run: false, source: { sha: 'abc' }, spec: SPEC })).toEqual({
      spec: SPEC,
      source: { sha: 'abc' },
    })
  })

  it('rejects anything that is not an OpenAPI 3.x document', () => {
    expect(toOpenApiImportBody({ swagger: '2.0', paths: {} })).toBeNull()
    expect(toOpenApiImportBody({ openapi: '2.0', paths: {} })).toBeNull()
    expect(toOpenApiImportBody({ openapi: '3.0.0' })).toBeNull()
    expect(toOpenApiImportBody({ openapi: '3.0.0', paths: [] })).toBeNull()
    expect(toOpenApiImportBody({ info: { name: 'Pet Store' }, item: [] })).toBeNull()
    expect(toOpenApiImportBody({ spec: { info: {} } })).toBeNull()
    expect(toOpenApiImportBody(null)).toBeNull()
  })
})

describe('summarizeOpenApiDocument', () => {
  it('counts the operations Postboy imports and the schemas', () => {
    expect(summarizeOpenApiDocument(SPEC)).toEqual({
      title: 'ISupply RX',
      version: '0.0.1',
      openapi: '3.1.0',
      operationCount: 3,
      schemaCount: 1,
    })
  })

  it('tolerates a document without info or components', () => {
    expect(summarizeOpenApiDocument({ openapi: '3.0.3', paths: {} })).toEqual({
      title: null,
      version: null,
      openapi: '3.0.3',
      operationCount: 0,
      schemaCount: 0,
    })
  })
})

describe('splitChangeKey', () => {
  it('splits a change key into method and path', () => {
    expect(splitChangeKey('GET /{}/api/v1/customers/{}')).toEqual({ method: 'GET', path: '/{}/api/v1/customers/{}' })
  })

  it('keeps an unknown method in the path', () => {
    expect(splitChangeKey('HEAD /x')).toEqual({ method: null, path: 'HEAD /x' })
  })
})


describe('originalPathsByKey', () => {
  it('maps normalized keys to the path as written', () => {
    expect(originalPathsByKey(SPEC).get('GET /{}/api/v1/barcodes')).toBe('/{tenant}/api/v1/barcodes')
    expect(originalPathsByKey(SPEC).get('POST /{}/api/v1/barcodes')).toBe('/{tenant}/api/v1/barcodes')
    expect(originalPathsByKey(SPEC).get('GET /api/health')).toBe('/api/health')
    // A path-level `parameters` entry is not a method and adds no key.
    expect(originalPathsByKey(SPEC).size).toBe(3)
  })

  it('keeps the first path when two normalize to the same key', () => {
    const spec = {
      openapi: '3.1.0',
      paths: {
        '/books/{id}': { get: { responses: {} } },
        '/books/{bookId}': { get: { responses: {} } },
      },
    }
    expect(originalPathsByKey(spec).get('GET /books/{}')).toBe('/books/{id}')
  })

  it('skips methods Postboy does not import and non-object entries', () => {
    const spec = {
      openapi: '3.1.0',
      paths: {
        '/api/health': { head: { responses: {} }, get: { responses: {} } },
        '/not-an-object': 'nope',
        '/an-array': [{ get: { responses: {} } }],
      },
    }
    const map = originalPathsByKey(spec)
    // Only the importable GET on /api/health counts.
    expect(map.size).toBe(1)
    expect(map.get('GET /api/health')).toBe('/api/health')
  })
})
