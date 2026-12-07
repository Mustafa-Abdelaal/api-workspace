import { useCallback } from 'react'
import { useUIStore } from '@/lib/store'
import { useVariableScopes } from '@/hooks/useVariableScopes'
import { useSecretKeyTest } from '@/hooks/useSecretKeyTest'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { authInjectionKeys } from '@/lib/authInjector'
import { buildHistoryRestore } from '@/lib/historyRestore'
import { describeRequestChanges, textBodyMode, type RequestChangeLine, type RequestSnapshot } from '@/lib/requestChanges'
import { interpolate } from '@/lib/interpolation'
import { serializeBinaryBody } from '@/lib/multipartBody'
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
 *  path now resolves differently — the caller should say so in either case — plus the
 *  change/kept lines, and the tab as it was before the load (what the editors mark changes against). */
export function useRestoreFromHistory({
  tab,
  endpoint,
  projectDefaultAuthType,
  projectDefaultAuthConfig,
}: UseRestoreFromHistoryOptions): (entry: JournalEntry) => { pathMatched: boolean; pathVariablesChanged: boolean; lines: RequestChangeLine[]; authIsLogin: boolean; before: RequestSnapshot } | null {
  const projectId = tab?.projectId || null
  const scopes = useVariableScopes(projectId)
  const isSecretKey = useSecretKeyTest(projectId)
  const { data: projectDefaultHeaders } = useProjectDefaultHeaders(tab?.projectId ?? '')
  const restoreDraftFromHistory = useUIStore((s) => s.restoreDraftFromHistory)
  const setSaveStatus = useUIStore((s) => s.setSaveStatus)

  return useCallback((entry: JournalEntry) => {
    if (!tab || !endpoint) return null
    const state = useUIStore.getState()
    const draft = state.requestDrafts[tab.id]
    const authDraft = state.authDrafts[tab.id]

    // Send injects the endpoint's *saved* auth (RequestPanel passes endpoint.auth_type/
    // auth_config to useExecuteRequest), but the request may have been sent before an
    // unsaved auth change or after it was saved — treat keys from both as injected, so a
    // recorded credential never comes back as an explicit header or query row.
    const saved = authInjectionKeys(endpoint.auth_type, endpoint.auth_config, projectDefaultAuthType, projectDefaultAuthConfig)
    const drafted = authDraft
      ? authInjectionKeys(authDraft.authType, authDraft.config, projectDefaultAuthType, projectDefaultAuthConfig)
      : { headers: [], query: [] }
    const injected = { headers: [...saved.headers, ...drafted.headers], query: [...saved.query, ...drafted.query] }

    // No draft yet (tab opened straight from History): build "current" from the endpoint's
    // saved values so the restore has something to diff against and applies to.
    const current = {
      headers: draft?.headers ?? (endpoint.headers ?? []).map((h) => ({ id: crypto.randomUUID(), key: h.key ?? '', value: h.value ?? '', enabled: h.enabled ?? true })),
      queryParams: state.queryParamDrafts[tab.id] ?? endpoint.query_params ?? EMPTY,
      pathParams: state.pathParamDrafts[tab.id] ?? {},
      body: draft?.body ?? endpoint.body ?? '',
      bodyMode: textBodyMode(state.bodyModes[tab.id] ?? 'form'),
      formRows: state.formRows[tab.id] ?? EMPTY,
      urlencodedRows: state.urlencodedRows[tab.id] ?? EMPTY,
      multipartRows: state.multipartRows[tab.id] ?? EMPTY,
    }

    const restore = buildHistoryRestore({
      entry,
      pathTemplates: [draft?.url ?? endpoint.path, endpoint.path],
      current,
      injectedHeaderKeys: [...(projectDefaultHeaders ?? []).map((h) => h.key), ...injected.headers],
      injectedQueryKeys: injected.query,
      authHeaderKeys: injected.headers,
      resolve: (template) => interpolate(template, scopes),
      isSecretKey,
    })

    // `auth` means "this endpoint's own auth adds it again"; when the effective auth is a
    // login (`inherit`) it's really the current login that's still used.
    const effectiveAuthType = authDraft?.authType ?? endpoint.auth_type
    const kept = restore.kept.map((k) =>
      k.keptBy === 'auth' && effectiveAuthType === 'inherit' ? { ...k, keptBy: 'login' as const } : k,
    )

    const before = {
      method: draft?.method ?? endpoint.method,
      url: draft?.url ?? endpoint.path,
      pathParams: current.pathParams,
      queryParams: current.queryParams,
      headers: current.headers,
      // The tab's own mode, so a switch from Form-data or Binary to a text body (or back) is a Body mode line.
      bodyMode: state.bodyModes[tab.id] ?? 'form',
      // A Binary tab's body is its file, which the rows hold (a file picked after the last save isn't in `draft.body`).
      body: state.bodyModes[tab.id] === 'binary' ? serializeBinaryBody(current.multipartRows) : current.body,
      formRows: current.formRows,
      urlencodedRows: current.urlencodedRows,
      multipartRows: current.multipartRows.filter((r) => r.kind !== 'binary'),
    }
    // An unrecognised recorded method keeps the tab's own (restore.method is null then); a restore with no
    // Form-data rows of its own leaves the tab's.
    // A Binary tab's body is the saved `{"file_name":…}` text and a Binary restore writes the same text, so the
    // same file is no change and another file is a Body line naming both files.
    const lines = describeRequestChanges(
      before,
      { ...restore, method: restore.method ?? before.method, multipartRows: restore.multipartRows ?? before.multipartRows },
      kept,
    )

    restoreDraftFromHistory(tab.id, restore)
    // A restore that changed anything makes the tab unsaved, so the returning Run view's
    // syncDraftFromServer effect can't reseed over the restore before the user sees it.
    if (lines.some((line) => line.kind !== 'kept')) {
      setSaveStatus(tab.id, 'unsaved')
    }
    return { pathMatched: restore.pathMatched, pathVariablesChanged: restore.pathVariablesChanged, lines, authIsLogin: effectiveAuthType === 'inherit', before }
  }, [tab, endpoint, projectDefaultAuthType, projectDefaultAuthConfig, scopes, projectDefaultHeaders, restoreDraftFromHistory, setSaveStatus, isSecretKey])
}
