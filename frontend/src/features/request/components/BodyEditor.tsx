import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { useDTOQuery } from '@/features/dtos/queries/useDTOQuery'
import { useFieldListForDTO } from '@/features/fields/queries/useFieldList'
import { GenerateDTODialog } from '@/features/dtos/components/GenerateDTODialog'
import { BODY_METHODS, OPTIONAL_BODY_METHODS } from '@/lib/constants'
import { locateJsonError, type JsonErrorLocation } from '@/lib/jsonError'
import { FormBodyEditor } from './FormBodyEditor'
import { UrlencodedBodyEditor } from './UrlencodedBodyEditor'
import { BinaryBodyEditor, MultipartBodyEditor } from './MultipartBodyEditor'
import { JsonBodyEditor } from './JsonBodyEditor'
import type { HttpMethod } from '@/types/endpoint'
import type { RequestHeader } from '@/types/request'
import { handleTablistKeyDown } from '@/lib/tablistKeys'
import { useBaselineName, useChangeMarks } from '@/components/journal/HistoryChangesContext'
import { RevertButton } from '@/components/journal/ChangeMarks'
import { Diff } from 'lucide-react'
import { RawBodyDiff } from './RawBodyDiff'
import { OptionalBodyHint } from './OptionalBodyHint'

const EMPTY_HEADERS: RequestHeader[] = []

interface BodyEditorProps {
  tabId: string
  method: HttpMethod
  endpointId?: string
  endpointName?: string | null
  projectId?: string
  /** Source-managed (ADR 038): the Form merges the contract's samples in (`useContractSampleMerge`),
   *  so its rows are never seeded from the DTO as values of the team's own. `null` while that isn't
   *  known yet (the project's integrations are loading): nothing is seeded until it is. */
  managed?: boolean | null
  /** The team's notes, keyed `body:<dotted path>` among others (ADR 038 §3). */
  fieldNotes?: Record<string, string> | null
  onNavigateToContract?: () => void
}

/**
 * Request body editor. Supports three modes:
 *   Form       — key-value rows, pre-populated from the DTO when one exists; serialized
 *                as a JSON object.
 *   Urlencoded — key-value rows serialized as `key=value&key2=value2` with a
 *                `Content-Type: application/x-www-form-urlencoded` default — for
 *                endpoints (e.g. OAuth2 token endpoints) that reject a JSON body.
 *   Raw        — raw JSON textarea with a non-blocking validity warning
 *
 * Mode is per-tab in Zustand. Toggling away from Form/Urlencoded serializes rows into
 * the raw draft body; switching into Form/Urlencoded parses the raw body (or seeds from
 * DTO fields on first switch) — Urlencoded also quick-loads the Form tab's rows when
 * present, so switching encoders on the same fields is instant. A fresh tab that mounts
 * already in Form mode is seeded from the DTO the same way, so a linked contract
 * populates the form without a manual toggle. PUT requests are sent as-is with the
 * correct HTTP verb — no method override.
 */
export function BodyEditor({ tabId, method, endpointId, endpointName, projectId, managed = false, fieldNotes, onNavigateToContract }: BodyEditorProps) {
  const body         = useUIStore((s) => s.requestDrafts[tabId]?.body ?? '')
  const setDraftBody = useUIStore((s) => s.setDraftBody)
  const bodyMode     = useUIStore((s) => s.bodyModes[tabId] ?? 'form')
  const setBodyMode  = useUIStore((s) => s.setBodyMode)
  const draftHeaders = useUIStore((s) => s.requestDrafts[tabId]?.headers ?? EMPTY_HEADERS)
  // A History tab marks a body (or its mode) that differs from the recording with a revert control in the strip.
  const marks = useChangeMarks()
  const wholeBodyChange = marks?.lines.find((l) => l.location === 'bodyMode' || (l.location === 'body' && l.key === '' && l.kind !== 'kept'))
  const baseline = useBaselineName()
  // A changed raw body whose old and new values are both shown (not hidden)
  // gets a Changes switch; the diff replaces the editor while it is on.
  const diffable =
    bodyMode === 'raw' &&
    wholeBodyChange?.location === 'body' &&
    wholeBodyChange.hidden === null &&
    wholeBodyChange.from !== null &&
    wholeBodyChange.to !== null

  const dtoQuery = useDTOQuery(endpointId ?? '')
  const dto = dtoQuery.data
  const fieldsQuery = useFieldListForDTO(dto?.id)
  const dtoFields = fieldsQuery.data ?? []
  // A source-managed endpoint's missing fields come in as samples instead (ADR 038 §4).
  const seedFields = managed ? undefined : dtoFields
  const [generateOpen, setGenerateOpen] = useState(false)
  const [showChanges, setShowChanges] = useState(false)
  // Once the body can no longer be diffed the switch state is dropped, so
  // turning a new change on can't resurrect a stale open diff mid-typing.
  if (!diffable && showChanges) setShowChanges(false)

  // Seed Form-mode rows from the linked DTO on mount (or once the DTO finishes
  // loading), not only on an explicit Raw→Form toggle click. setBodyMode's
  // 'form' branch already no-ops when rows exist for this tab, so this can't
  // clobber an in-progress draft — it only fills a genuinely empty form.
  // Waits for both the DTO and its field-list queries to settle (not just
  // `dto?.id`) so a fields fetch still in flight when the DTO resolves isn't
  // seeded with a premature empty array.
  const dtoQueryReady = !endpointId || dtoQuery.isSuccess || dtoQuery.isError
  const fieldsQueryReady = !dto?.id || fieldsQuery.isSuccess || fieldsQuery.isError
  const readyToSeed = dtoQueryReady && fieldsQueryReady && managed !== null
  const seededRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (bodyMode !== 'form' || !readyToSeed) return
    const seedKey = `${tabId}:${dto?.id ?? 'none'}`
    if (seededRef.current.has(seedKey)) return
    seededRef.current.add(seedKey)
    setBodyMode(tabId, 'form', seedFields)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId, bodyMode, dto?.id, readyToSeed])

  if (!BODY_METHODS.has(method)) return null

  function handleSwitchToForm() {
    setBodyMode(tabId, 'form', seedFields)
  }

  function handleSwitchToUrlencoded() {
    setBodyMode(tabId, 'urlencoded', dtoFields)
  }

  function handleSwitchToMultipart() {
    setBodyMode(tabId, 'multipart', dtoFields)
  }

  function handleSwitchToBinary() {
    setBodyMode(tabId, 'binary')
  }

  function handleSwitchToRaw() {
    setBodyMode(tabId, 'raw')
  }

  const effectiveContentType = draftHeaders
    .find((h) => h.enabled && h.key.toLowerCase() === 'content-type')
    ?.value ?? ''
  const isJsonContentType = effectiveContentType.toLowerCase().includes('application/json')

  let isValidJson = true
  let jsonErrorLocation: JsonErrorLocation | null = null
  let missingRequired: string[] = []
  let isBodyObject = false
  if (bodyMode === 'raw' && body.trim()) {
    try {
      const parsed = JSON.parse(body)
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        isBodyObject = true
        if (isJsonContentType) {
          const requiredFields = dtoFields.filter((f) => f.required).map((f) => f.name)
          missingRequired = requiredFields.filter((name) => !(name in parsed))
        }
      }
    } catch (err) {
      isValidJson = false
      jsonErrorLocation = locateJsonError(body, err)
    }
  }

  return (
    <div className="flex flex-col gap-0">
      {/* Mode toggle strip */}
      <div className="flex items-center px-2 pt-2 pb-1">
      <div
        className="flex items-center gap-0"
        role="tablist" onKeyDown={handleTablistKeyDown}
        aria-label="Body input mode"
      >
        <button
          role="tab"
          aria-selected={bodyMode === 'form'}
          onClick={handleSwitchToForm}
          className={cn(
            'h-6 px-3 text-xs font-medium rounded-l border border-border transition-colors',
            bodyMode === 'form'
              ? 'bg-muted/60 text-foreground border-border'
              : 'bg-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          Fields
        </button>
        <button
          role="tab"
          aria-selected={bodyMode === 'urlencoded'}
          onClick={handleSwitchToUrlencoded}
          className={cn(
            'h-6 px-3 text-xs font-medium border border-l-0 border-border transition-colors',
            bodyMode === 'urlencoded'
              ? 'bg-muted/60 text-foreground'
              : 'bg-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          Urlencoded
        </button>
        <button
          role="tab"
          aria-selected={bodyMode === 'multipart'}
          onClick={handleSwitchToMultipart}
          className={cn(
            'h-6 px-3 text-xs font-medium border border-l-0 border-border transition-colors',
            bodyMode === 'multipart'
              ? 'bg-muted/60 text-foreground'
              : 'bg-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          Form-data
        </button>
        <button
          role="tab"
          aria-selected={bodyMode === 'binary'}
          onClick={handleSwitchToBinary}
          className={cn(
            'h-6 px-3 text-xs font-medium border border-l-0 border-border transition-colors',
            bodyMode === 'binary'
              ? 'bg-muted/60 text-foreground'
              : 'bg-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          Binary
        </button>
        <button
          role="tab"
          aria-selected={bodyMode === 'raw'}
          onClick={handleSwitchToRaw}
          className={cn(
            'h-6 px-3 text-xs font-medium rounded-r border border-l-0 border-border transition-colors',
            bodyMode === 'raw'
              ? 'bg-muted/60 text-foreground'
              : 'bg-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          Raw
        </button>
      </div>
      {OPTIONAL_BODY_METHODS.has(method) && <OptionalBodyHint method={method} />}
      {marks && wholeBodyChange && (
        <span className="group/mark inline-flex items-center gap-1 ml-auto">
          {diffable && (
            <button
              type="button"
              aria-pressed={showChanges}
              onClick={() => setShowChanges(!showChanges)}
              className={cn(
                'inline-flex items-center gap-1 h-6 px-2 text-xs rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                showChanges && 'bg-muted/60 text-foreground',
              )}
              title={`Show what changed from ${baseline}`}
            >
              <Diff size={12} aria-hidden="true" />
              Changes
            </button>
          )}
          <RevertButton always label="Revert body" onClick={() => marks.revert(wholeBodyChange)} />
        </span>
      )}
      </div>

      {/* Form mode */}
      {bodyMode === 'form' && (
        <FormBodyEditor
          tabId={tabId}
          dtoFields={dtoFields}
          endpointId={endpointId}
          endpointName={endpointName}
          projectId={projectId}
          hasDTO={!!dto}
          managed={!!managed}
          fieldNotes={fieldNotes}
          onNavigateToContract={onNavigateToContract}
        />
      )}

      {/* Urlencoded mode */}
      {bodyMode === 'urlencoded' && (
        <UrlencodedBodyEditor tabId={tabId} projectId={projectId} />
      )}

      {/* Form-data mode */}
      {bodyMode === 'multipart' && (
        <MultipartBodyEditor tabId={tabId} projectId={projectId} />
      )}

      {/* Binary mode */}
      {bodyMode === 'binary' && (
        <BinaryBodyEditor tabId={tabId} requestHeaders={draftHeaders.filter((h) => h.enabled)} />
      )}

      {/* Raw mode */}
      {bodyMode === 'raw' && (
        <div className="flex flex-col gap-1.5 px-2 pb-2">
          {diffable && showChanges ? (
            <RawBodyDiff before={wholeBodyChange.from ?? ''} after={wholeBodyChange.to ?? ''} />
          ) : (
            <JsonBodyEditor
              value={body}
              onChange={(value) => setDraftBody(tabId, value)}
              isInvalid={!isValidJson}
              placeholder={'{\n  "key": "value"\n}'}
            />
          )}
          {!isValidJson && (
            <p className="text-xs text-amber-700 dark:text-amber-400" role="alert">
              Invalid JSON — the body will be sent as-is
              {jsonErrorLocation && ` (line ${jsonErrorLocation.line}, column ${jsonErrorLocation.column})`}
            </p>
          )}
          {isValidJson && missingRequired.length > 0 && (
            <p className="text-xs text-yellow-700 dark:text-yellow-400" role="alert" aria-label="Missing required fields">
              ⚠ {missingRequired.length} required field{missingRequired.length > 1 ? 's' : ''} missing:{' '}
              {missingRequired.map((f) => `\`${f}\``).join(', ')}
            </p>
          )}
          {isBodyObject && endpointId && (
            <button
              type="button"
              className="self-start text-xs text-muted-foreground hover:text-foreground transition-colors"
              onClick={() => setGenerateOpen(true)}
            >
              Save this shape as the request schema
            </button>
          )}
        </div>
      )}

      {endpointId && (
        <GenerateDTODialog
          open={generateOpen}
          onClose={() => setGenerateOpen(false)}
          endpointId={endpointId}
          existingDtoId={dto?.id}
          bodySource={body}
        />
      )}
    </div>
  )
}
