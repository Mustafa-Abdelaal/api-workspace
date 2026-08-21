import { useEffect, useRef, useState } from 'react'
import { X, Plus, Lock, Eye, EyeOff, TriangleAlert } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { CopyValueButton } from '@/components/CopyValueButton'
import { VariableInput } from './VariableInput'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { useUpdateEndpoint } from '@/features/endpoints/queries/useEndpointMutations'
import { getVisibleProjectDefaultHeaders, normalizeHeaderKey } from '@/lib/headerDedupe'
import { isForbiddenHeaderName } from '@/lib/forbiddenHeaders'
import type { RequestHeader } from '@/types/request'
import type { ProjectDefaultHeader } from '@/types/project'
import type { EndpointAuthType } from '@/types/endpoint'
import type { AuthConfig } from '@/lib/authInjector'

interface HeadersEditorProps {
  tabId: string
  projectId?: string
  /** When set, edits persist to the endpoint's `headers` column (debounced), matching
   * ParamsEditor's autosave — headers otherwise lived only in the ephemeral per-tab draft
   * and vanished on refresh/reopen (audit F-H3). Omitted in contexts with no real
   * endpoint (e.g. ScratchpadPanel), where edits stay draft-only as before. */
  endpointId?: string
  projectDefaultHeaders?: ProjectDefaultHeader[]
  authType?: EndpointAuthType
  authConfig?: AuthConfig | null
  projectDefaultAuthType?: EndpointAuthType | null
  projectDefaultAuthConfig?: AuthConfig | null
}

/** `{{var}}`-wrap a bare variable name, but leave an already-templated value alone —
 * the Key-variable field's own autocomplete inserts `{{apiKey}}`, and `buildAuthHeaders`
 * now accepts both forms, so the preview must not double-wrap it (audit F-A2). */
function asTemplate(value: string): string {
  return value.includes('{{') ? value : `{{${value}}}`
}

/**
 * The header this request will actually send, resolved the same way
 * `resolveRequestAuthHeaders` resolves it — including `'inherit'`, which is the DB
 * default and therefore the most common state: it previously rendered nothing at all,
 * making "inherits Bearer" and "inherits nothing" visually identical (audit F-A7).
 */
function getAuthHeaderRow(
  authType: EndpointAuthType | undefined,
  config: AuthConfig | null | undefined,
  projectDefaultAuthType: EndpointAuthType | null | undefined,
  projectDefaultAuthConfig: AuthConfig | null | undefined,
): { key: string; value: string; inherited: boolean } | null {
  const inherited = authType === 'inherit'
  const effectiveType = inherited ? (projectDefaultAuthType ?? 'none') : authType
  const effectiveConfig = inherited ? projectDefaultAuthConfig : config

  if (!effectiveType || effectiveType === 'none' || effectiveType === 'inherit') return null
  switch (effectiveType) {
    case 'bearer': {
      const scheme = effectiveConfig?.scheme?.trim() || 'Bearer'
      return {
        key: 'Authorization',
        value: `${scheme} ${effectiveConfig?.token ?? (effectiveConfig?.tokenVariable ? `{{${effectiveConfig.tokenVariable}}}` : '<token>')}`,
        inherited,
      }
    }
    case 'basic':
      return {
        key: 'Authorization',
        value: `Basic <encoded ${effectiveConfig?.username ?? (effectiveConfig?.usernameVariable ? `{{${effectiveConfig.usernameVariable}}}` : 'username')}>`,
        inherited,
      }
    case 'api_key':
      // A query-param API key is injected into the URL, not a header (see
      // `buildAuthQueryParams`) — previewing a header row here would claim a header that
      // never reaches the wire, the exact "preview lies about what's sent" failure mode
      // this function exists to close for `'inherit'` (2026-08-17 audit F-A3/new).
      if (effectiveConfig?.keyLocation === 'query') return null
      return {
        key: effectiveConfig?.keyHeader ?? 'X-API-Key',
        value: asTemplate(effectiveConfig?.keyVariable ?? 'api_key'),
        inherited,
      }
    default:
      return null
  }
}

const EMPTY_HEADERS: RequestHeader[] = []
const EMPTY_DISABLED: string[] = []

/** Browsers silently drop this header when sent directly from a `fetch()` call — no
 * error, no warning, the row just never reaches the wire (audit F-H5). Rendered next
 * to the offending row instead of leaving that failure mode silent. */
function ForbiddenHeaderWarning({ headerKey }: { headerKey: string }) {
  return (
    <span
      className="shrink-0 text-amber-700 dark:text-amber-400"
      title={`Browsers block scripts from setting "${headerKey.trim()}" directly — it will be silently dropped when this request is sent without going through the backend proxy.`}
      aria-label={`Warning: "${headerKey.trim()}" cannot be set by the browser and may be dropped`}
    >
      <TriangleAlert size={11} />
    </span>
  )
}

export function HeadersEditor({
  tabId,
  projectId,
  endpointId,
  projectDefaultHeaders,
  authType,
  authConfig,
  projectDefaultAuthType,
  projectDefaultAuthConfig,
}: HeadersEditorProps) {
  const headers = useUIStore((s) => s.requestDrafts[tabId]?.headers ?? EMPTY_HEADERS)
  const addHeader = useUIStore((s) => s.addHeader)
  const removeHeader = useUIStore((s) => s.removeHeader)
  const updateHeader = useUIStore((s) => s.updateHeader)
  const disabledProjectHeaders = useUIStore((s) => s.disabledProjectHeaders[tabId] ?? EMPTY_DISABLED)
  const toggleDisabledProjectHeader = useUIStore((s) => s.toggleDisabledProjectHeader)

  const updateEndpoint = useUpdateEndpoint(projectId ?? '')
  const setSaveStatus = useUIStore((s) => s.setSaveStatus)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
  }, [])

  // Single persistence entrypoint, called alongside every store mutation below —
  // mirrors ParamsEditor's applyRows (debounced autosave triggered by the edit itself,
  // never by a passive effect watching the draft, which would also fire on tab-switch
  // reseeds and risk overwriting an endpoint's headers with a stale/empty value).
  function persistHeaders(nextHeaders: RequestHeader[]) {
    if (!endpointId) return
    setSaveStatus(tabId, 'unsaved')
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      setSaveStatus(tabId, 'saving')
      updateEndpoint.mutate({
        id: endpointId,
        payload: { headers: nextHeaders.map(({ key, value, enabled }) => ({ key, value, enabled })) },
      }, {
        onSuccess: () => setSaveStatus(tabId, 'saved'),
        onError: () => setSaveStatus(tabId, 'unsaved'),
      })
    }, 500)
  }

  function handleAddHeader() {
    addHeader(tabId)
    persistHeaders([...headers, { id: '', key: '', value: '', enabled: true }])
  }

  function handleRemoveHeader(headerId: string) {
    removeHeader(tabId, headerId)
    persistHeaders(headers.filter((h) => h.id !== headerId))
  }

  function handleUpdateHeader(headerId: string, patch: Partial<Omit<RequestHeader, 'id'>>) {
    updateHeader(tabId, headerId, patch)
    persistHeaders(headers.map((h) => (h.id === headerId ? { ...h, ...patch } : h)))
  }

  // Fetched once at this level and passed down — avoids redundant hook calls per row.
  const suggestions = useAllVariableSuggestions(projectId)

  // Shared with `ScenarioStepCard.tsx` — dedupes duplicate project-default rows
  // and suppresses any whose key an endpoint-specific header already overrides
  // (Phase 6.2 P0-2/P1-3).
  const visibleProjectDefaults = getVisibleProjectDefaultHeaders(projectDefaultHeaders ?? [], headers)

  // Dispatch drops the derived auth header entirely when the user has typed their own
  // enabled `Authorization` row (`useExecuteRequest.ts`'s `hasAuthHeader`), so previewing
  // one here would claim a header that never reaches the wire — the same preview-vs-wire
  // divergence audit F-A7 flagged for `'inherit'`, in the opposite direction.
  const hasExplicitAuthHeader = headers.some(
    (h) => h.enabled && h.key.trim().toLowerCase() === 'authorization',
  )
  const derivedAuthRow = getAuthHeaderRow(authType, authConfig, projectDefaultAuthType, projectDefaultAuthConfig)
  const authHeaderRow = hasExplicitAuthHeader && derivedAuthRow?.key.toLowerCase() === 'authorization'
    ? null
    : derivedAuthRow

  // A project default sharing the auth-derived header's key never reaches the wire — the
  // dispatch builders now make auth win that collision outright (2026-08-17 audit F-A4) —
  // so render it struck-through with an explanation instead of silently stacking two rows
  // with no indication either overrides the other.
  const overriddenDefaultKey = authHeaderRow?.key.toLowerCase()
  const [authHeaderRevealed, setAuthHeaderRevealed] = useState(false)

  // Mask the auth header value when not revealed. Matches on the first whitespace-
  // separated token (the scheme — `Bearer`, `Basic`, or a custom override like `Token`/
  // `ApiKey` per F-A3's `scheme` field) rather than a hardcoded `Bearer|Basic` literal, so a
  // custom-scheme credential is masked instead of rendering unmasked by default.
  const maskedAuthValue = authHeaderRow
    ? authHeaderRow.value.replace(/^(\S+)\s+.*$/, (_match, prefix: string) => `${prefix} ${'•'.repeat(24)}`)
    : ''

  return (
    <div className="flex flex-col gap-1 p-2">
      {/* Auth-derived header — locked read-only row, managed via Auth tab */}
      {authHeaderRow && (
        <>
          <div className="group flex items-center gap-2 min-w-0">
            <div className="w-4 h-4 shrink-0" />
            <span
              className="flex-1 min-w-0 h-7 font-mono text-xs text-muted-foreground flex items-center px-2 rounded border border-dashed border-yellow-400/20 truncate select-none"
              title={authHeaderRow.key}
            >
              {authHeaderRow.key}
            </span>
            <span
              className="flex-1 min-w-0 h-7 font-mono text-xs text-muted-foreground flex items-center gap-1 px-2 rounded border border-dashed border-yellow-400/20 select-none"
              title={authHeaderRevealed ? authHeaderRow.value : 'Click to reveal'}
            >
              <span className="truncate">{authHeaderRevealed ? authHeaderRow.value : maskedAuthValue}</span>
              <CopyValueButton value={authHeaderRow.value} />
            </span>
            <span
              className="shrink-0 flex items-center gap-1"
              title={
                authHeaderRow.inherited
                  ? "Inherited from the project's default auth — edit in Project Settings → Auth"
                  : 'Derived from Auth tab — edit in Auth tab'
              }
              aria-label={authHeaderRow.inherited ? 'Project-inherited auth header' : 'Auth-derived header'}
            >
              <Lock size={9} className="text-yellow-700 dark:text-yellow-400" />
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
                onClick={() => setAuthHeaderRevealed((v) => !v)}
                aria-label={authHeaderRevealed ? 'Hide authorization value' : 'Show authorization value'}
              >
                {authHeaderRevealed ? <EyeOff size={12} /> : <Eye size={12} />}
              </Button>
            </span>
          </div>
          {(visibleProjectDefaults.length > 0 || headers.length > 0) && (
            <div className="h-px bg-border/20 my-0.5" />
          )}
        </>
      )}

      {/* Project default headers — shown as inherited, toggleable */}
      {visibleProjectDefaults.length > 0 && (
        <>
          {visibleProjectDefaults.map((ph) => {
            const isDisabled = disabledProjectHeaders.includes(ph.id)
            const isOverridden = !isDisabled && overriddenDefaultKey === normalizeHeaderKey(ph.key)
            return (
              <div key={ph.id} className="group flex items-center gap-2 min-w-0">
                <Checkbox
                  checked={!isDisabled}
                  onCheckedChange={() => toggleDisabledProjectHeader(tabId, ph.id)}
                  aria-label={`Enable project header ${ph.key}`}
                />
                <span
                  className={cn(
                    'flex-1 min-w-0 h-7 font-mono text-xs text-muted-foreground flex items-center px-2 rounded border border-dashed border-border/40 truncate select-none',
                    isOverridden && 'line-through decoration-destructive/70',
                  )}
                  title={ph.key}
                >
                  {ph.key}
                </span>
                <span
                  className={cn(
                    'flex-1 min-w-0 h-7 font-mono text-xs text-muted-foreground flex items-center gap-1 px-2 rounded border border-dashed border-border/40 select-none',
                    isOverridden && 'line-through decoration-destructive/70',
                  )}
                  title={ph.value}
                >
                  <span className="truncate">{ph.value}</span>
                  <CopyValueButton value={ph.value} />
                </span>
                {!isDisabled && !isOverridden && isForbiddenHeaderName(ph.key) && (
                  <ForbiddenHeaderWarning headerKey={ph.key} />
                )}
                <span
                  className="text-[10px] text-muted-foreground shrink-0 text-right select-none"
                  title={
                    isOverridden
                      ? `Not sent — overridden by this endpoint's ${authHeaderRow?.key} auth header`
                      : 'Inherited from project'
                  }
                >
                  {isOverridden ? 'overridden by auth' : 'project'}
                </span>
              </div>
            )
          })}
          {headers.length > 0 && <div className="h-px bg-border/20 my-0.5" />}
        </>
      )}

      {headers.map((header) => (
        <div key={header.id} className="group flex items-center gap-2 min-w-0">
          <Checkbox
            id={`header-enabled-${header.id}`}
            checked={header.enabled}
            onCheckedChange={(checked) =>
              handleUpdateHeader(header.id, { enabled: checked })
            }
            aria-label="Enable header"
          />
          <div className="flex-1 min-w-0">
            <VariableInput
              value={header.key}
              onChange={(key) => handleUpdateHeader(header.id, { key })}
              suggestions={suggestions}
              placeholder="Header name"
              aria-label="Header name"
              chips
            />
          </div>
          <div className="flex-1 min-w-0 h-7 flex items-center gap-1 px-2 rounded border border-input bg-input/30">
            <VariableInput
              value={header.value}
              onChange={(value) => handleUpdateHeader(header.id, { value })}
              suggestions={suggestions}
              placeholder="Value"
              aria-label="Header value"
              className="flex-1 min-w-0 bg-transparent border-0 shadow-none focus-visible:ring-0 p-0 h-7 text-xs font-mono text-foreground"
              chips
            />
            <CopyValueButton value={header.value} />
          </div>
          {header.enabled && isForbiddenHeaderName(header.key) && (
            <ForbiddenHeaderWarning headerKey={header.key} />
          )}
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
            onClick={() => handleRemoveHeader(header.id)}
            aria-label="Remove header"
          >
            <X className="w-3 h-3" />
          </Button>
        </div>
      ))}

      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs text-muted-foreground self-start mt-1 flex items-center gap-1"
        onClick={handleAddHeader}
      >
        <Plus size={11} />
        Add Header
      </Button>
    </div>
  )
}
