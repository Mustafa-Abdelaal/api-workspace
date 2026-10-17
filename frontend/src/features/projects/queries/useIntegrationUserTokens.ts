import { useQuery } from '@tanstack/react-query'
import { listIntegrationUserTokens } from '@/features/projects/api'

/** Nested under the project, so invalidating `['projects']` (e.g. after a member is removed, which
 *  revokes their code server-side) refetches the codes too. */
export const integrationUserTokensQueryKey = (projectId: string, integrationId: string) =>
  ['projects', projectId, 'integrations', integrationId, 'user-tokens'] as const

/** Personal sync codes (ADR 037 §2): every member's for the owner, only your own for anyone else. */
export function useIntegrationUserTokens(projectId: string, integrationId: string) {
  return useQuery({
    queryKey: integrationUserTokensQueryKey(projectId, integrationId),
    queryFn: () => listIntegrationUserTokens(integrationId),
    enabled: !!projectId && !!integrationId,
  })
}
