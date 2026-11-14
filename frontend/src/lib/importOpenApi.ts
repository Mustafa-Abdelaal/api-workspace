import type { HttpMethod } from '@/types/endpoint'

/** The file import body (ADR 028 §1): the push's wrapper without `dry_run`, which the dialog sets
 *  per request. */
export interface OpenApiImportBody {
  spec: Record<string, unknown>
  source?: Record<string, unknown> | null
}

export interface OpenApiDocumentSummary {
  title: string | null
  version: string | null
  openapi: string
  /** Operations Postboy can import (GET, POST, PUT, PATCH, DELETE). */
  operationCount: number
  schemaCount: number
}

const IMPORTABLE_METHODS = ['get', 'post', 'put', 'patch', 'delete']

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isOpenApi3(value: unknown): value is Record<string, unknown> {
  return isObject(value) && typeof value.openapi === 'string' && value.openapi.startsWith('3.') && isObject(value.paths)
}

/**
 * The import body for a parsed file, or null when it isn't an OpenAPI 3.x document. Accepts a bare
 * document and the `postboy:sync --output` wrapper (`{ dry_run, source, spec }`); the wrapper's
 * `dry_run` is dropped because the dialog previews first and imports on request.
 */
export function toOpenApiImportBody(parsed: unknown): OpenApiImportBody | null {
  if (isOpenApi3(parsed)) return { spec: parsed }
  if (isObject(parsed) && isOpenApi3(parsed.spec)) {
    return isObject(parsed.source) ? { spec: parsed.spec, source: parsed.source } : { spec: parsed.spec }
  }
  return null
}

export function summarizeOpenApiDocument(spec: Record<string, unknown>): OpenApiDocumentSummary {
  const info = isObject(spec.info) ? spec.info : {}
  const paths = isObject(spec.paths) ? Object.values(spec.paths) : []
  const components = isObject(spec.components) ? spec.components : {}
  return {
    title: typeof info.title === 'string' && info.title.trim() !== '' ? info.title : null,
    version: typeof info.version === 'string' ? info.version : null,
    openapi: String(spec.openapi),
    operationCount: paths.reduce<number>(
      (count, item) => count + (isObject(item) ? IMPORTABLE_METHODS.filter((m) => isObject(item[m])).length : 0),
      0,
    ),
    schemaCount: isObject(components.schemas) ? Object.keys(components.schemas).length : 0,
  }
}

/** Maps each normalized import change key to the path exactly as written in the spec. The reply's
 *  `changes[].key` is normalized (`{}` for every parameter), so the original parameter names are
 *  looked up here; a key with no match keeps its own path. */
export function originalPathsByKey(spec: Record<string, unknown>): Map<string, string> {
  const result = new Map<string, string>()
  const paths = isObject(spec.paths) ? spec.paths : {}
  for (const [path, item] of Object.entries(paths)) {
    if (!path.startsWith('/') || !isObject(item)) continue
    const normalizedPath = path.replace(/\{[^{}/]*\}/g, '{}')
    for (const method of IMPORTABLE_METHODS) {
      if (!isObject(item[method])) continue
      const key = `${method.toUpperCase()} ${normalizedPath}`
      if (!result.has(key)) result.set(key, path)
    }
  }
  return result
}

/** Splits an import change key (`GET /{}/api/v1/customers`) into its method and path. */
export function splitChangeKey(key: string): { method: HttpMethod | null; path: string } {
  const space = key.indexOf(' ')
  const method = key.slice(0, space)
  const known: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
  return known.includes(method as HttpMethod)
    ? { method: method as HttpMethod, path: key.slice(space + 1) }
    : { method: null, path: key }
}
