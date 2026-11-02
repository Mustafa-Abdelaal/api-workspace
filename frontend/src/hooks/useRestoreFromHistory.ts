import { useCallback } from 'react'
import { useUIStore } from '@/lib/store'
import { useVariableScopes } from '@/hooks/useVariableScopes'
import { useSecretKeyTest } from '@/hooks/useSecretKeyTest'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { authInjectionKeys } from '@/lib/authInjector'
import { buildHistoryRestore } from '@/lib/historyRestore'
import { interpolate } from '@/lib/interpolation'
import type { AuthConfig } from '@/lib/authInjector'
import type { WorkspaceTab } from '@/lib/store'
import type { Endpoint, EndpointAuthType } from '@/types/endpoint'
import type { JournalEntry } from '@/types/execution'

const EMPTY: never[] = []

interface UseRestoreFromHistoryOptions {
  tab: WorkspaceTab | undefined
  endpoint: Endpoint | undefined
  projectDefaultAuthType?: EndpointAuthType | null
  projectDefaultAuthConfig?: AuthConfig | null
}

/** History's "Load into Run" for an endpoint tab: rebases the recorded request onto the
 *  endpoint (see `buildHistoryRestore`) against this tab's current draft, auth and
 *  variables, and applies it. Returns whether the recorded URL matched the endpoint's
 *  path (when it didn't, the current path was kept) and whether a `{{variable}}` in the
 *  path now resolves differently — the caller should say so in either case. */
export function useRestoreFromHistory({
  tab,
  endpoint,
  projectDefaultAuthType,
  projectDefaultAuthConfig,
}: UseRestoreFromHistoryOptions): (entry: JournalEntry) => { pathMatched: boolean; pathVariablesChanged: boolean } | null {
  const projectId = tab?.projectId || null
  const scopes = useVariableScopes(projectId)
  const isSecretKey = useSecretKeyTest(projectId)
  const { data: projectDefaultHeaders } = useProjectDefaultHeaders(tab?.projectId ?? '')
  const restoreDraftFromHistory = useUIStore((s) => s.restoreDraftFromHistory)

  return useCallback((entry: JournalEntry) => {
    if (!tab || !endpoint) return null
    const state = useUIStore.getState()
    const draft = state.requestDrafts[tab.id]
    if (!draft) return null

    // Send injects the endpoint's *saved* auth (RequestPanel passes endpoint.auth_type/
    // auth_config to useExecuteRequest), but the request may have been sent before an
    // unsaved auth change or after it was saved — treat keys from both as injected, so a
    // recorded credential never comes back as an explicit header or query row.
    const authDraft = state.authDrafts[tab.id]
    const saved = authInjectionKeys(endpoint.auth_type, endpoint.auth_config, projectDefaultAuthType, projectDefaultAuthConfig)
    const drafted = authDraft
      ? authInjectionKeys(authDraft.authType, authDraft.config, projectDefaultAuthType, projectDefaultAuthConfig)
      : { headers: [], query: [] }
    const injected = { headers: [...saved.headers, ...drafted.headers], query: [...saved.query, ...drafted.query] }

    const restore = buildHistoryRestore({
      entry,
      pathTemplates: [draft.url, endpoint.path],
      current: {
        headers: draft.headers,
        queryParams: state.queryParamDrafts[tab.id] ?? endpoint.query_params ?? EMPTY,
        pathParams: state.pathParamDrafts[tab.id] ?? {},
        body: draft.body,
        bodyMode: state.bodyModes[tab.id] ?? 'form',
        formRows: state.formRows[tab.id] ?? EMPTY,
        urlencodedRows: state.urlencodedRows[tab.id] ?? EMPTY,
      },
      injectedHeaderKeys: [...(projectDefaultHeaders ?? []).map((h) => h.key), ...injected.headers],
      injectedQueryKeys: injected.query,
      resolve: (template) => interpolate(template, scopes),
      isSecretKey,
    })
    restoreDraftFromHistory(tab.id, restore)
    return { pathMatched: restore.pathMatched, pathVariablesChanged: restore.pathVariablesChanged }
  }, [tab, endpoint, projectDefaultAuthType, projectDefaultAuthConfig, scopes, projectDefaultHeaders, restoreDraftFromHistory, isSecretKey])
}
