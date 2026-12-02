import { useRef, useState } from 'react'
import type { ComponentProps } from 'react'
import { X, Plus, Lock, Eye, EyeOff, TriangleAlert, KeyRound } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { playRowAdd, playRowRemove, playTick } from '@/lib/sakuga/playRow'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { CopyValueButton } from '@/components/CopyValueButton'
import { VariableInput } from './VariableInput'
import { FieldNote } from '@/components/FieldNote'
import { fieldNoteId, findFieldNote } from '@/lib/fieldNotes'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { getVisibleProjectDefaultHeaders, normalizeHeaderKey } from '@/lib/headerDedupe'
import { isForbiddenHeaderName } from '@/lib/forbiddenHeaders'
import { parseBulkKeyValue, serializeBulkKeyValue } from '@/lib/bulkKeyValue'
import type { RequestHeader } from '@/types/request'
import type { ProjectDefaultHeader } from '@/types/project'
import type { EndpointAuthType } from '@/types/endpoint'
import type { AuthConfig } from '@/lib/authInjector'
import { oauth2TokenVariable } from '@/lib/oauth2'
import { handleTablistKeyDown } from '@/lib/tablistKeys'
import { useChangeMarks, lineForRow, ghostLines } from '@/components/journal/HistoryChangesContext'
import { ChangedValue, GhostRow, RevertButton, CHANGED_ROW_CLASS } from '@/components/journal/ChangeMarks'

interface HeadersEditorProps {
  tabId: string
  projectId?: string
  /** The team's notes; a header row shows the one keyed `header:<name>` under it (ADR 038 §3). */
  fieldNotes?: Record<string, string> | null
  projectDefaultHeaders?: ProjectDefaultHeader[]
  authType?: EndpointAuthType
  authConfig?: AuthConfig | null
  projectDefaultAuthType?: EndpointAuthType | null
  projectDefaultAuthConfig?: AuthConfig | null
  /** A History tab: the rows (by id) holding a hidden value that the chosen auth or a project default header
   *  replaces. They are not sent, so they neither hide the default nor stand in for the credential, and each
   *  carries a key icon saying the login sends it instead. */
  replacedHeaderIds?: string[]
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
    case 'oauth2':
      return {
        key: 'Authorization',
        value: `${effectiveConfig?.scheme?.trim() || 'Bearer'} {{${oauth2TokenVariable(effectiveConfig ?? {})}}}`,
        inherited,
      }
    default:
      return null
  }
}

const EMPTY_HEADERS: RequestHeader[] = []
const EMPTY_DISABLED: string[] = []
const EMPTY_REPLACED: string[] = []

/** A header row's on/off box: it plays tick when it becomes checked and untick when it becomes unchecked, on the visible box. */
function EnableCheckbox({ onCheckedChange, ...props }: ComponentProps<typeof Checkbox>) {
  const boxRef = useRef<HTMLButtonElement>(null)
  return (
    <Checkbox
      ref={boxRef}
      {...props}
      onCheckedChange={(checked, details) => {
        playTick(boxRef.current, checked)
        onCheckedChange?.(checked, details)
      }}
    />
  )
}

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
  fieldNotes,
  projectDefaultHeaders,
  authType,
  authConfig,
  projectDefaultAuthType,
  projectDefaultAuthConfig,
  replacedHeaderIds = EMPTY_REPLACED,
}: HeadersEditorProps) {
  const headers = useUIStore((s) => s.requestDrafts[tabId]?.headers ?? EMPTY_HEADERS)
  const addHeader = useUIStore((s) => s.addHeader)
  const removeHeader = useUIStore((s) => s.removeHeader)
  const updateHeader = useUIStore((s) => s.updateHeader)
  const setHeadersBulk = useUIStore((s) => s.setHeadersBulk)
  const disabledProjectHeaders = useUIStore((s) => s.disabledProjectHeaders[tabId] ?? EMPTY_DISABLED)
  const toggleDisabledProjectHeader = useUIStore((s) => s.toggleDisabledProjectHeader)
  const openTab = useUIStore((s) => s.openTab)
  const setProjectSettingsSubTab = useUIStore((s) => s.setProjectSettingsSubTab)

  // Inherited rows are edited in Project Settings, which otherwise opens only from the sidebar
  // gear (UX-settings-entry-hidden).
  function openProjectSettings(subTab: 'headers' | 'auth') {
    if (!projectId) return
    setProjectSettingsSubTab(projectId, subTab)
    openTab({ type: 'project', id: projectId, endpointId: '', projectId })
  }

  // Persistence happens only via RequestPanel's manual Save action (2026-08-30
  // auto-save removal); the unsaved-changes dot is now derived directly from a
  // draft-vs-saved diff (see `lib/endpointDraftDiff.ts`), so store mutations below no
  // longer need to flag the tab unsaved themselves.
  function handleAddHeader() {
    addHeader(tabId)
  }

  function handleRemoveHeader(headerId: string) {
    removeHeader(tabId, headerId)
  }

  function handleUpdateHeader(headerId: string, patch: Partial<Omit<RequestHeader, 'id'>>) {
    updateHeader(tabId, headerId, patch)
  }

  // Bulk mode ("Table" | "Bulk Edit") is local, component-scoped state, matching the
  // Form-First Input Principle's Form/Raw toggle pattern (docs/rules/postman-ui.md) —
  // only the custom rows below are editable in bulk; the auth-derived and project-
  // default rows above stay locked/inherited either way. `bulkText` is the raw
  // textarea's own source of truth while active (never reconstructed from `headers`
  // mid-edit, so a trailing `:` or in-progress line doesn't get clobbered on every
  // keystroke) — committed to the store immediately on each change, same as the Raw
  // JSON body editor.
  const [bulkMode, setBulkMode] = useState(false)
  const [bulkText, setBulkText] = useState('')

  function handleSwitchToTable() {
    setBulkMode(false)
  }

  function handleSwitchToBulk() {
    setBulkText(serializeBulkKeyValue(headers))
    setBulkMode(true)
  }

  function handleBulkTextChange(text: string) {
    setBulkText(text)
    setHeadersBulk(
      tabId,
      parseBulkKeyValue(text).map((row) => ({ ...row, id: crypto.randomUUID() })),
    )
  }

  // Fetched once at this level and passed down — avoids redundant hook calls per row.
  const suggestions = useAllVariableSuggestions(projectId)
  // A History tab marks what differs from its recording on the row (null in every other tab).
  const marks = useChangeMarks()

  // Shared with `ScenarioStepCard.tsx` — dedupes duplicate project-default rows
  // and suppresses any whose key an endpoint-specific header already overrides
  // (Phase 6.2 P0-2/P1-3).
  // Only an enabled row replaces a default on the wire (`buildExecutionRequest.ts`), so only an
  // enabled row hides it here — e.g. the Postman import's turned-off multipart Content-Type.
  const sentHeaders = headers.filter((h) => h.enabled && !replacedHeaderIds.includes(h.id))
  const visibleProjectDefaults = getVisibleProjectDefaultHeaders(projectDefaultHeaders ?? [], sentHeaders)

  // Dispatch drops the derived auth header entirely when the user has typed their own
  // enabled `Authorization` row (`useExecuteRequest.ts`'s `hasAuthHeader`), so previewing
  // one here would claim a header that never reaches the wire — the same preview-vs-wire
  // divergence audit F-A7 flagged for `'inherit'`, in the opposite direction.
  const hasExplicitAuthHeader = sentHeaders.some(
    (h) => h.key.trim().toLowerCase() === 'authorization',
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
    <div className="flex flex-col gap-1 p-2" data-kv-editor>
      {/* Auth-derived header — locked read-only row, managed via Auth tab */}
      {authHeaderRow && (
        <>
          <div className={cn('group/mark group flex items-center gap-2 min-w-0', marks?.authChanged && CHANGED_ROW_CLASS)} title={marks?.authChanged ? `Not in ${marks?.baselineName}` : undefined}>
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
              <div key={ph.id} className={cn('group/mark group flex items-center gap-2 min-w-0', marks?.defaultHeadersSwapped && !isDisabled && CHANGED_ROW_CLASS)}>
                <EnableCheckbox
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

      {projectId && (visibleProjectDefaults.length > 0 || authHeaderRow?.inherited) && (
        <p className="px-0.5 pb-1 text-[10px] text-muted-foreground">
          Inherited rows are set in{' '}
          {visibleProjectDefaults.length > 0 && (
            <button
              type="button"
              className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              onClick={() => openProjectSettings('headers')}
            >
              Project Settings → Headers
            </button>
          )}
          {visibleProjectDefaults.length > 0 && authHeaderRow?.inherited && ' and '}
          {authHeaderRow?.inherited && (
            <button
              type="button"
              className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              onClick={() => openProjectSettings('auth')}
            >
              Project Settings → Auth
            </button>
          )}
          .
        </p>
      )}

      <div
        className="flex items-center gap-0 mb-1"
        role="tablist" onKeyDown={handleTablistKeyDown}
        aria-label="Header input mode"
      >
        <button
          role="tab"
          aria-selected={!bulkMode}
          onClick={handleSwitchToTable}
          className={cn(
            'h-6 px-3 text-xs font-medium rounded-l border border-border transition-colors',
            !bulkMode
              ? 'bg-muted/60 text-foreground border-border'
              : 'bg-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          Table
        </button>
        <button
          role="tab"
          aria-selected={bulkMode}
          onClick={handleSwitchToBulk}
          className={cn(
            'h-6 px-3 text-xs font-medium rounded-r border border-l-0 border-border transition-colors',
            bulkMode
              ? 'bg-muted/60 text-foreground'
              : 'bg-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          Bulk Edit
        </button>
      </div>

      {bulkMode ? (
        <div className="flex flex-col gap-1.5">
          <textarea
            value={bulkText}
            onChange={(e) => handleBulkTextChange(e.target.value)}
            placeholder={'Content-Type: application/json\nAuthorization: Bearer {{token}}\n// X-Debug: 1'}
            aria-label="Bulk edit headers"
            spellCheck={false}
            className="min-h-[140px] w-full resize-y rounded border border-input bg-input/30 px-2 py-1.5 text-xs font-mono text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring transition-colors"
          />
          <p className="text-[10px] text-muted-foreground">
            One <span className="font-mono">key: value</span> pair per line. Prefix a line with{' '}
            <span className="font-mono">//</span> to disable it.
          </p>
        </div>
      ) : (
        <>
          {headers.length > 0 && (
            <div className="flex items-center gap-2 min-w-0 px-0.5 select-none" aria-hidden="true">
              <span className="w-4 shrink-0" />
              <span className="flex-1 min-w-0 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Key</span>
              <span className="flex-1 min-w-0 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Value</span>
              <span className="w-7 shrink-0" />
            </div>
          )}
          {headers.map((header) => {
            const note = findFieldNote(fieldNotes, 'header', header.key)
            const noteId = note ? fieldNoteId(`${tabId}-header`, header.id) : undefined
            const mark = marks ? lineForRow(marks.lines, 'header', header, headers, true) : null
            return (
            <div key={header.id} className="flex flex-col gap-0.5 min-w-0">
            <div
              data-kv-row
              className={cn(
                'group/mark group flex items-center gap-2 min-w-0 transition-opacity',
                (!header.enabled || replacedHeaderIds.includes(header.id)) && 'opacity-50',
                mark && CHANGED_ROW_CLASS,
              )}
              title={mark?.kind === 'added' ? `Not in ${marks?.baselineName}` : undefined}
            >
              <EnableCheckbox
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
                {mark && <ChangedValue line={mark} />}
                <VariableInput
                  value={header.value}
                  onChange={(value) => handleUpdateHeader(header.id, { value })}
                  suggestions={suggestions}
                  placeholder="Value"
                  aria-label="Header value"
                  aria-describedby={noteId}
                  className="flex-1 min-w-0 bg-transparent border-0 shadow-none focus-visible:ring-0 p-0 h-7 text-xs font-mono text-foreground"
                  chips
                />
                <CopyValueButton value={header.value} />
              </div>
              {replacedHeaderIds.includes(header.id) && (
                <span className="shrink-0 text-muted-foreground" title="Hidden in History. Sent with your login instead, so this row is not sent.">
                  <KeyRound size={11} aria-hidden="true" />
                  <span className="sr-only">Hidden in History; not sent, your login sends this header instead</span>
                </span>
              )}
              {header.enabled && isForbiddenHeaderName(header.key) && (
                <ForbiddenHeaderWarning headerKey={header.key} />
              )}
              {marks && mark && mark.kind !== 'added' && (
                <RevertButton label={`Revert header ${header.key}`} onClick={() => marks.revert(mark)} />
              )}
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
                onClick={(e) => {
                  playRowRemove(e.currentTarget)
                  handleRemoveHeader(header.id)
                }}
                aria-label="Remove header"
              >
                <X className="w-3 h-3" />
              </Button>
            </div>
            {note && noteId && <FieldNote id={noteId} note={note} className="pl-6 pr-9" />}
            </div>
            )
          })}

          {marks && ghostLines(marks.lines, 'header', headers, true).map((line) => (
            <GhostRow key={`${line.key}:${line.index}`} line={line} onRestore={() => marks.revert(line)} />
          ))}

          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground self-start mt-1 flex items-center gap-1"
            onClick={(e) => {
              handleAddHeader()
              playRowAdd(e.currentTarget)
            }}
          >
            <Plus size={11} />
            Add Header
          </Button>
        </>
      )}
    </div>
  )
}
