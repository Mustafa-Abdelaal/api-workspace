import { useCallback } from 'react'
import { toast } from 'sonner'
import { useUIStore } from '@/lib/store'
import { useUpdateEndpoint } from '@/features/endpoints/queries/useEndpointMutations'
import { getParamsBasePath } from '@/lib/urlUtils'
import { pickPathParams } from '@/lib/urlTokens'
import { toastApiError } from '@/lib/toastError'
import { ApiError } from '@/lib/api'
import { serializeFormRowsToJson, serializeUrlencodedRowsToBody } from '@/lib/serializeBody'
import type { Endpoint } from '@/types/endpoint'
import type { AuthConfig } from '@/lib/authInjector'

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
 * path, query params, headers, and auth — in a single request. This is the one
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
  const setSaveStatus = useUIStore((s) => s.setSaveStatus)
  const markDraftSeeded = useUIStore((s) => s.markDraftSeeded)
  const updateEndpoint = useUpdateEndpoint(projectId)

  const save = useCallback((onSettled?: (ok: boolean) => void) => {
    if (!endpoint) return
    const authType = authDraft?.authType ?? endpoint.auth_type
    const authConfig = authType === 'none' || authType === 'inherit'
      ? null
      : (authDraft?.config ? { ...authDraft.config, type: authType as AuthConfig['type'] } : endpoint.auth_config)

    // Form/Urlencoded rows only serialize into `draft.body` on an explicit switch to
    // Raw (see `setBodyMode`) — reading `draft.body` directly here would persist a
    // stale body whenever the user edited rows without ever toggling to Raw first,
    // which is exactly how a typed-in body used to silently vanish on reopen (the
    // endpoint had no `body` column at all until now — see docs/phase-6.md audit).
    // Serialize the *currently active* mode's rows the same way Raw-toggle does.
    const effectiveMode = bodyMode ?? 'form'
    const body = effectiveMode === 'urlencoded'
      ? serializeUrlencodedRowsToBody(urlencodedRows ?? [])
      : effectiveMode === 'form'
        ? serializeFormRowsToJson(formRows ?? [])
        : (draft?.body ?? '')

    const path = getParamsBasePath(draft?.url ?? endpoint.path)

    setSaveStatus(tabId, 'saving')
    updateEndpoint.mutate(
      {
        id: endpoint.id,
        payload: {
          method: draft?.method ?? endpoint.method,
          path,
          path_params: pickPathParams(path, pathParamDraft ?? endpoint.path_params),
          query_params: (queryParamDraft ?? endpoint.query_params ?? []).map(
            ({ key, value, enabled }) => ({ key, value, enabled }),
          ),
          headers: (draft?.headers ?? endpoint.headers ?? []).map(
            ({ key, value, enabled }) => ({ key, value, enabled }),
          ),
          auth_type: authType,
          auth_config: authConfig,
          body: body || null,
          body_mode: effectiveMode,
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
  }, [endpoint, draft, queryParamDraft, pathParamDraft, authDraft, bodyMode, formRows, urlencodedRows, tabId, updateEndpoint, setSaveStatus, markDraftSeeded])

  return { save, isSaving: updateEndpoint.isPending }
}
