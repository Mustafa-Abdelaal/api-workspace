import { resolveEffectiveAuthConfig } from '@/lib/authInjector'
import { normalizeHeaderKey } from '@/lib/headerDedupe'
import type { ScenarioStep } from '@/types/scenario'
import type { InheritedAuth } from '@/lib/authAreas'
import type { ProjectDefaultHeader } from '@/types/project'

/**
 * Returns true when a step sends no login credentials at all.
 *
 * A step sends no login when:
 * - It has an explicit `Authorization` header (any casing) — false, it sends credentials
 * - Its effective auth config (after resolving `inherit` against the project default) is `null`
 *   (i.e. the resolved type is `none` or `inherit` with no project default)
 * - The project's default headers do not contain an `Authorization` header
 */
export function stepSendsNoLogin(
  step: Pick<ScenarioStep, 'auth_type' | 'auth_config' | 'headers'>,
  inherited: Pick<InheritedAuth, 'authType' | 'authConfig'>,
  projectDefaultHeaders?: Pick<ProjectDefaultHeader, 'key'>[],
): boolean {
  // Any explicit Authorization header in the step means credentials are sent
  const headers = step.headers ?? {}
  for (const key of Object.keys(headers)) {
    if (normalizeHeaderKey(key) === 'authorization') return false
  }

  // Any Authorization header in project defaults means credentials are sent
  if (projectDefaultHeaders) {
    for (const header of projectDefaultHeaders) {
      if (normalizeHeaderKey(header.key) === 'authorization') return false
    }
  }

  const effective = resolveEffectiveAuthConfig(
    step.auth_type,
    step.auth_config,
    inherited.authType,
    inherited.authConfig,
  )

  return effective === null
}