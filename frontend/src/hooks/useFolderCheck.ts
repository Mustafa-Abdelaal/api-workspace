import { useCallback, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useFolderList } from '@/features/folders/queries/useFolderList'
import { useAuthAreas } from '@/features/projects/queries/useAuthAreas'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useEnvironmentList, useEnvironmentVariableList } from '@/features/variables/queries/useEnvironments'
import { useGlobalVariableList, useVariableOverrideList } from '@/features/variables/queries/usePersonalVariables'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useInheritedAuthResolver } from '@/hooks/useInheritedAuth'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import {
  buildFolderCheckRequest,
  folderCheckOutcome,
  folderCheckTargets,
  holdsBackBody,
  loadResponseContract,
  skipReason,
  type FolderCheckOutcome,
  type FolderCheckRequestContext,
} from '@/lib/folderCheck'
import { authInjectionKeys } from '@/lib/authInjector'
import { buildEnvironmentScope, buildVariableMap } from '@/lib/interpolation'
import { dispatch } from '@/lib/requestDispatcher'
import { useUIStore } from '@/lib/store'
import { useFolderCheckStore } from '@/stores/folderCheckStore'

/**
 * Runs the check a tab asked for: every GET in the tab's folder and its subfolders, or every GET in
 * the whole project when `folderId` is `null`, one at a time. Nothing but the outcomes is kept: no
 * History entry, saved result, extraction rule, login or retry. The environment and every variable
 * scope are fixed when the run starts, so it carries on unchanged while the user works in another tab.
 */
export function useFolderCheck(tabId: string, projectId: string, folderId: string | null) {
  const queryClient = useQueryClient()
  const endpoints = useEndpointList(projectId)
  const folders = useFolderList(projectId)
  const projects = useProjectList()
  const environments = useEnvironmentList(projectId)
  const { environmentId, environment } = useGoverningEnvironment(projectId)
  const projectVars = useProjectVariableList(projectId)
  const envVars = useEnvironmentVariableList(environmentId)
  const globals = useGlobalVariableList()
  const overrides = useVariableOverrideList(projectId)
  const defaultHeaders = useProjectDefaultHeaders(projectId)
  const areas = useAuthAreas(projectId)
  const resolveInherited = useInheritedAuthResolver(projectId)
  const { globalScope, overrideScope } = usePersonalVariableScopes(projectId)
  const run = useFolderCheckStore((s) => s.runs[tabId])

  // A run waits for all it resolves from: a missing list would send other values than the endpoint tab.
  const needed = [endpoints, folders, projects, environments, projectVars, globals, overrides, defaultHeaders, areas, ...(environmentId ? [envVars] : [])]
  const ready = needed.every((query) => query.data !== undefined)
  const loadFailed = needed.some((query) => query.isError && query.data === undefined)

  const start = useCallback(async () => {
    const targets = folderCheckTargets(folderId, folders.data ?? [], endpoints.data ?? [])
    const projectRows = projectVars.data ?? []
    const { sessionOverrides, disabledProjectHeaders } = useUIStore.getState()
    const scopes = [
      sessionOverrides,
      overrideScope,
      buildEnvironmentScope(environmentId ? (envVars.data ?? []) : [], projectRows),
      buildVariableMap(projectRows.map((v) => ({ key: v.key, value: v.value ?? '' }))),
      globalScope,
    ]
    const baseUrl = projects.data?.find((p) => p.id === projectId)?.base_url ?? ''
    const store = useFolderCheckStore.getState()
    const controller = store.begin(tabId, targets.length, environment?.name ?? null)

    for (const endpoint of targets) {
      const context: FolderCheckRequestContext = {
        scopes,
        baseUrl,
        inherited: resolveInherited(endpoint.id),
        projectDefaultHeaders: defaultHeaders.data ?? [],
        // An endpoint tab's id is its endpoint's, so its switched-off default headers apply here too.
        disabledProjectHeaderIds: disabledProjectHeaders[endpoint.id] ?? [],
      }
      const built = buildFolderCheckRequest(endpoint, context)
      const reason = skipReason(built, holdsBackBody(endpoint, built, !!window.electronAPI?.sendGetWithBody))
      let outcome: FolderCheckOutcome
      if (reason) {
        outcome = { kind: 'skipped', reason }
      } else {
        const { authType, authConfig } = context.inherited
        const credentialHeaders = authInjectionKeys(endpoint.auth_type, endpoint.auth_config, authType, authConfig).headers
        const { response } = await dispatch(built.request, { signal: controller.signal, waitSeconds: endpoint.wait_seconds, credentialHeaders })
        if (controller.signal.aborted) return
        // A contract that can't be loaded leaves the reply unchecked, never passed.
        const contract = await loadResponseContract(queryClient, endpoint).catch(() => null)
        outcome = folderCheckOutcome(response, contract)
      }
      if (controller.signal.aborted) return
      store.addResult(tabId, controller, { endpointId: endpoint.id, method: endpoint.method, path: endpoint.path, outcome })
    }
    store.finish(tabId, controller)
  }, [
    tabId, projectId, folderId, queryClient, folders.data, endpoints.data, projects.data, projectVars.data, envVars.data,
    defaultHeaders.data, environmentId, environment?.name, overrideScope, globalScope, resolveInherited,
  ])

  const status = run?.status
  useEffect(() => {
    // A tab being closed must not start a run again once its results are dropped.
    if (!ready || !useUIStore.getState().openTabs.some((t) => t.id === tabId)) return
    // Read from the store, so an effect that runs twice starts one run. No run at all is a reopened tab.
    const current = useFolderCheckStore.getState().runs[tabId]?.status
    if (current === undefined || current === 'requested') void start()
  }, [ready, status, tabId, start])

  function runAgain() {
    for (const query of needed) if (query.isError) void query.refetch()
    useFolderCheckStore.getState().request(tabId)
  }
  const stop = () => useFolderCheckStore.getState().stop(tabId)

  return {
    run,
    folderName: folderId === null ? projects.data?.find((p) => p.id === projectId)?.name : folders.data?.find((f) => f.id === folderId)?.name,
    loadFailed,
    runAgain,
    stop,
  }
}
