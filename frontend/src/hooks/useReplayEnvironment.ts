import { useMemo } from 'react'
import { useEnvironmentList } from '@/features/variables/queries/useEnvironments'
import { useEnvironmentBaseUrlEntries } from '@/hooks/useWorkflowBaseUrls'
import { isProductionLikeEnvironment } from '@/lib/environmentName'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { hostnameOf } from '@/lib/historySettings'

export interface ReplayEnvironment {
  /** The environment the address goes to, or (when `uncertain`) the production-like one it might go to. */
  environmentName: string | null
  /** Where the address goes can't be checked yet: an environment's Base URL is still loading or failed
   *  to load. A write Send then asks, as for production. */
  uncertain: boolean
  /** What a History tab names beside its Send choice: the selected environment when the address is also its
   *  own, else the single environment that owns it, else nothing. Never decided by looking like production,
   *  so a project whose environments share one address does not print a red production label while another
   *  environment is selected (the guard above still asks, off `environmentName`). */
  labelName: string | null
}

const NONE: ReplayEnvironment = { environmentName: null, uncertain: false, labelName: null }

/** The project environment a History tab's Send is judged by, found by the host name of the address it
 *  will use (not by the environment selected now: a recorded address can belong to another one).
 *  Environments whose Base URL has that host name are the candidates. When any candidate looks like
 *  production, that one is the answer, so a write asks even while another environment is selected. A single
 *  candidate is the answer, and among several the selected one when it is a candidate. While an
 *  environment's Base URL is unknown (its variables are still loading or failed to load) and that
 *  environment looks like production, the answer is that one, marked `uncertain`; while the environment
 *  list itself is unknown, it is `uncertain` with no name. `environmentName: null` (and not uncertain)
 *  means the host does not identify an environment: the caller then passes no target, so the selected
 *  environment's own guard applies. */
export function useReplayEnvironment(projectId: string, address: string | null, enabled: boolean): ReplayEnvironment {
  const { data: environments = [], isSuccess: environmentsKnown } = useEnvironmentList(enabled ? projectId : null)
  const { entries, unknownEnvironmentIds } = useEnvironmentBaseUrlEntries(projectId, enabled)
  const { environmentId: governingId } = useGoverningEnvironment(enabled ? projectId : null)

  return useMemo(() => {
    const host = enabled && address ? hostnameOf(address) : null
    if (!host) return NONE
    const matchingIds = new Set(
      entries.filter((e) => e.environmentId !== null && hostnameOf(e.baseUrl) === host).map((e) => e.environmentId),
    )
    const matches = environments.filter((e) => matchingIds.has(e.id))
    const chosen = matches.find((e) => e.id === governingId) ?? (matches.length === 1 ? matches[0] : undefined)
    // While the selected environment's own address is unknown it may be an owner too: name none rather than a guess.
    const labelName = governingId !== null && unknownEnvironmentIds.includes(governingId) ? null : (chosen?.name ?? null)
    const production = matches.find((e) => isProductionLikeEnvironment(e.name))
    if (production) return { environmentName: production.name, uncertain: false, labelName }
    const unknown = new Set(unknownEnvironmentIds)
    const unknownProduction = environments.find((e) => unknown.has(e.id) && isProductionLikeEnvironment(e.name))
    if (unknownProduction) return { environmentName: unknownProduction.name, uncertain: true, labelName: null }
    if (!environmentsKnown) return { environmentName: null, uncertain: true, labelName: null }
    return { environmentName: labelName, uncertain: false, labelName }
  }, [enabled, address, entries, unknownEnvironmentIds, environments, environmentsKnown, governingId])
}
