import { useCallback } from 'react'
import { toast } from 'sonner'
import { useUIStore } from '@/lib/store'
import { useUpdateEndpoint } from '@/features/endpoints/queries/useEndpointMutations'
import { toastApiError } from '@/lib/toastError'
import { ApiError } from '@/lib/api'
import { buildCurrentFormState } from '@/lib/endpointDraftDiff'
import { normalizeChainRules } from '@/lib/chainRules'
import { useKeepsSourceFields } from '@/features/projects/queries/useProjectIntegrations'
import type { Endpoint } from '@/types/endpoint'

/** `toastApiError` deliberately stays silent on a 422 — every other caller shows
 *  inline per-field errors instead. This save action has no such field-level UI (Save
 *  persists all four editors' fields in one shot, with no shared error-display
 *  surface), so a 422 here would otherwise vanish with no signal at all — the exact
 *  failure this whole error handler exists to close. */
function notifySaveError(error: unknown): void {
  if (error instanceof ApiError && error.status === 422) {
    toast.error(error.payload.message || 'Could not save — check the values you entered.')
    return
  }
  toastApiError(error)
}

/**
 * Persists every endpoint-owned field currently pending in a tab's draft — method,
 * path, query params, headers, auth, body and extraction rules — in a single request. This is the one
 * manual save action that replaced per-editor autosave in ParamsEditor, HeadersEditor,
 * AuthPanel, and RequestPanel's own method/path effect, each of which now only marks
 * `saveStatus` unsaved on edit (2026-08-30). Used by both RequestPanel's Save button/
 * Ctrl+S and TabBar's "Save and close" unsaved-changes confirmation, so both act on
 * the exact same draft state regardless of which sub-tab is currently mounted.
 */
export function useSaveEndpointDraft(tabId: string, projectId: string, endpoint: Endpoint | undefined) {
  const draft = useUIStore((s) => s.requestDrafts[tabId])
  const queryParamDraft = useUIStore((s) => s.queryParamDrafts[tabId])
  const pathParamDraft = useUIStore((s) => s.pathParamDrafts[tabId])
  const authDraft = useUIStore((s) => s.authDrafts[tabId])
  const bodyMode = useUIStore((s) => s.bodyModes[tabId])
  const formRows = useUIStore((s) => s.formRows[tabId])
  const urlencodedRows = useUIStore((s) => s.urlencodedRows[tabId])
  const multipartRows = useUIStore((s) => s.multipartRows[tabId])
  const chainRules = useUIStore((s) => s.chainRules[tabId])
  const setSaveStatus = useUIStore((s) => s.setSaveStatus)
  const markDraftSeeded = useUIStore((s) => s.markDraftSeeded)
  const updateEndpoint = useUpdateEndpoint(projectId)
  // A source-managed endpoint's method, path and query keys are sent as shown but never saved
  // (ADR 038 §2, F24-RUN); the rest of the tab (the team layer) saves as usual. An imported
  // endpoint counts as managed until its project is known to have no integration.
  const sourceManaged = useKeepsSourceFields(endpoint)

  const save = useCallback((onSettled?: (ok: boolean) => void) => {
    if (!endpoint) return
    // The single source of truth for "what Save submits" — also used by the
    // unsaved-changes diff (lib/endpointDraftDiff.ts) so the two can never disagree.
    const formState = buildCurrentFormState(endpoint, {
      draft, queryParamDraft, pathParamDraft, authDraft, bodyMode, formRows, urlencodedRows, multipartRows, chainRules, sourceManaged,
    })

    setSaveStatus(tabId, 'saving')
    updateEndpoint.mutate(
      {
        id: endpoint.id,
        payload: {
          // Left out for a source-managed endpoint, so a Save from a tab opened before a push
          // can't put back the method or path that push replaced.
          ...(sourceManaged ? {} : { method: formState.method, path: formState.path }),
          path_params: Object.keys(formState.pathParams).length > 0 ? formState.pathParams : null,
          query_params: formState.queryParams,
          headers: formState.headers,
          auth_type: formState.authType,
          auth_config: formState.authConfig,
          body: formState.body || null,
          body_mode: formState.bodyMode,
          // ADR 034: only when this tab changed them, so an untouched endpoint keeps `null` and a
          // save of other fields can't overwrite rules another member saved meanwhile.
          ...(JSON.stringify(formState.chainRules) !== JSON.stringify(normalizeChainRules(endpoint.chain_rules))
            ? { chain_rules: formState.chainRules }
            : {}),
          // Only when this tab changed it, for the same reason.
          ...(formState.waitSeconds !== (endpoint.wait_seconds ?? null) ? { wait_seconds: formState.waitSeconds } : {}),
        },
      },
      {
        onSuccess: (updated) => {
          setSaveStatus(tabId, 'saved')
          markDraftSeeded(tabId, updated.updated_at)
          onSettled?.(true)
        },
        // A failed save used to revert `saveStatus` to 'unsaved' with no further signal —
        // visually identical to a tab that was never saved at all, so a real failure (a
        // validation 422 from the new header/query-param shape check below, a dropped
        // connection, ...) went unnoticed (2026-08-30 impeccable critique, both
        // assessments independently flagged this). A toast makes the failure itself
        // visible; the reverted status still lets the user retry with Save/Ctrl+S.
        onError: (error) => { setSaveStatus(tabId, 'unsaved'); notifySaveError(error); onSettled?.(false) },
      },
    )
  }, [endpoint, draft, queryParamDraft, pathParamDraft, authDraft, bodyMode, formRows, urlencodedRows, multipartRows, chainRules, sourceManaged, tabId, updateEndpoint, setSaveStatus, markDraftSeeded])

  return { save, isSaving: updateEndpoint.isPending }
}
