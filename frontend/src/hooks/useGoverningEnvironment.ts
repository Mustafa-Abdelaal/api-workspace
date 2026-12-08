import { useEnvironmentList } from '@/features/variables/queries/useEnvironments'
import { useUIStore } from '@/lib/store'
import type { Environment } from '@/types/variable'

interface GoverningEnvironment {
  environmentId: string | null
  environment: Environment | null
}

/**
 * Resolves the environment that actually governs variable resolution for `projectId`.
 * `activeEnvironmentId` (`useUIStore`) is a single, global "currently selected" value —
 * it is only meaningful for `projectId` when it belongs to that project's own environment
 * list, mirroring the membership check `TopBar.tsx` already performs to reconcile the
 * top-bar selector against whichever project is focused in the sidebar. Without this check,
 * a Scenario Suite belonging to a different project than whatever's currently focused could
 * silently resolve variables against a foreign project's environment, or see "no environment"
 * even when its own project has one active (Phase 6.2 P0-5/P0-6).
 *
 * `projectId` may be `null` (e.g. a scratchpad tab with no fixed project) — `useEnvironmentList`
 * already disables its query in that case, so this simply resolves to no governing environment.
 *
 * `targetEnvironmentId` asks for another environment of the project instead of the selected one,
 * without changing the selection (`null`: none). Left out, the selected one governs.
 */
export function useGoverningEnvironment(projectId: string | null, targetEnvironmentId?: string | null): GoverningEnvironment {
  const selectedEnvironmentId = useUIStore((s) => s.activeEnvironmentId)
  const activeEnvironmentId = targetEnvironmentId === undefined ? selectedEnvironmentId : targetEnvironmentId
  const { data: environments = [] } = useEnvironmentList(projectId)
  const environment =
    activeEnvironmentId == null ? null : (environments.find((e) => e.id === activeEnvironmentId) ?? null)
  return { environmentId: environment?.id ?? null, environment }
}
