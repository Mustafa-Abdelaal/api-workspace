import type { AuthConfig } from '@/lib/authInjector'
import type { Endpoint, EndpointHeaderRow, QueryParamRow, UpdateEndpointPayload } from '@/types/endpoint'

function strip(value: string, search: string): string {
  return value.split(search).join('')
}

function stripAuthConfig(config: AuthConfig, search: string): { config: AuthConfig; changed: boolean } {
  let changed = false
  const result = { ...config }

  for (const key of Object.keys(result) as (keyof AuthConfig)[]) {
    const value = result[key]
    if (typeof value === 'string' && value.includes(search)) {
      changed = true
      ;(result as Record<string, unknown>)[key] = strip(value, search)
    }
  }

  return { config: result, changed }
}

function stripRows<T extends QueryParamRow | EndpointHeaderRow>(
  rows: T[],
  search: string,
): { rows: T[]; changed: boolean } {
  let changed = false
  const result = rows.map((row) => {
    const key = row.key.includes(search) ? strip(row.key, search) : row.key
    const value = row.value.includes(search) ? strip(row.value, search) : row.value
    if (key !== row.key || value !== row.value) {
      changed = true
      return { ...row, key, value }
    }
    return row
  })

  return { rows: result, changed }
}

/**
 * Strips every literal occurrence of `search` from an endpoint's path, query params,
 * headers, and auth config string fields. Returns `null` when `search` is blank or the
 * endpoint contains no occurrence, so callers can skip issuing a PATCH for it.
 */
export function stripStringFromEndpoint(endpoint: Endpoint, search: string): UpdateEndpointPayload | null {
  if (!search) return null

  let changed = false
  const payload: UpdateEndpointPayload = {}

  if (endpoint.path.includes(search)) {
    changed = true
    payload.path = strip(endpoint.path, search)
  }

  if (endpoint.query_params) {
    const { rows, changed: rowsChanged } = stripRows(endpoint.query_params, search)
    if (rowsChanged) {
      changed = true
      payload.query_params = rows
    }
  }

  if (endpoint.headers) {
    const { rows, changed: rowsChanged } = stripRows(endpoint.headers, search)
    if (rowsChanged) {
      changed = true
      payload.headers = rows
    }
  }

  if (endpoint.auth_config) {
    const { config, changed: configChanged } = stripAuthConfig(endpoint.auth_config, search)
    if (configChanged) {
      changed = true
      payload.auth_config = config
    }
  }

  return changed ? payload : null
}
