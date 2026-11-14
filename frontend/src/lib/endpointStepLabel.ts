import type { Endpoint } from '@/types/endpoint'

/** A name other endpoints of the project share (a synced summary does) cannot tell steps apart,
 *  and an unnamed endpoint would lose its method, so both fall back to `METHOD path`. */
export function endpointStepLabel(
  endpoint: Pick<Endpoint, 'method' | 'path' | 'name'>,
  projectEndpoints: Array<Pick<Endpoint, 'name'>>,
): string {
  const name = endpoint.name?.trim() ?? ''
  if (!name) return `${endpoint.method} ${endpoint.path}`
  const normalized = name.toLowerCase()
  const shared = projectEndpoints.filter((e) => (e.name ?? '').trim().toLowerCase() === normalized).length >= 2
  return shared ? `${endpoint.method} ${endpoint.path}` : name
}
