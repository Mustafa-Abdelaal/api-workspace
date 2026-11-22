import { useState, useId } from 'react'
import { useUIStore } from '@/lib/store'
import { ArrowRight, ChevronUp, FileCode2, Layers, ShieldCheck, AlertTriangle, Shield, ShieldOff, Lock, Unlock, StickyNote, BookOpen } from 'lucide-react'
import { InlineMarkdown } from '@/components/InlineMarkdown'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { useDTOQuery } from '@/features/dtos/queries/useDTOQuery'
import { useFieldListForDTO } from '@/features/fields/queries/useFieldList'
import { useFieldListForResource } from '@/features/fields/queries/useFieldList'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { useIsSourceManaged } from '@/features/projects/queries/useProjectIntegrations'
import { useDriftValidation } from '@/hooks/useDriftValidation'
import { useExecutionStore } from '@/stores/executionStore'
import { describeResponseShape } from '@/lib/responseContract'
import { resolveEffectiveAuthConfig } from '@/lib/authInjector'
import type { Endpoint, EndpointAuthType } from '@/types/endpoint'

/** Target-aware: `undefined` just switches the workspace to the Contract tab;
 *  `{ type: 'resource', resourceId }` additionally opens that resource's
 *  ResourceFieldManager so a populated-state click jumps straight into editing. */
type ContractNavigateTarget = { type: 'dto' } | { type: 'resource'; resourceId: string }

interface EndpointSummaryCardProps {
  endpoint: Endpoint
  tabId: string
  onNavigateToContract: (target?: ContractNavigateTarget) => void
  onNavigateToAuth: () => void
  /** The auth type an `inherit` endpoint resolves to (the viewer's active login in its area,
   * ADR 039) — `undefined` while the project isn't loaded, so the strip falls back to a bare "Inherited". */
  projectDefaultAuthType: EndpointAuthType | null | undefined
  /** `Tenant API · Seller`, named in the strip's tooltip once the project has more than one login. */
  inheritedLabel?: string | null
  /** Read-only members get "None defined"/"None linked" as plain text, not contract CTAs. */
  canEdit: boolean
  /** Set while the last response can be saved as the response Resource: shows "Use this response" beside "None linked". */
  onUseResponse?: () => void
  /** Whether to show the "(unsaved)" mark — only endpoint tabs have a Save action. */
  showAuthUnsaved?: boolean
}

// ── DTOSummary ─────────────────────────────────────────────────────────────────

function DTOSummary({
  endpointId,
  canEdit,
  onNavigateToContract,
}: {
  endpointId: string
  canEdit: boolean
  onNavigateToContract: (target?: ContractNavigateTarget) => void
}) {
  const { data: dto, isLoading } = useDTOQuery(endpointId)
  const { data: fields } = useFieldListForDTO(dto?.id)

  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1 truncate">
        <FileCode2 size={10} className="shrink-0" />
        Request Schema
      </span>
      {isLoading ? (
        <span className="text-xs text-muted-foreground">—</span>
      ) : dto ? (
        <button
          type="button"
          className="block max-w-full truncate text-xs text-foreground font-mono leading-tight text-left hover:underline underline-offset-2"
          onClick={() => onNavigateToContract({ type: 'dto' })}
          aria-label={canEdit ? 'Edit request schema' : 'View request schema'}
          title={canEdit ? 'Request schema defined — click to edit' : 'Request schema defined — click to view'}
        >
          {dto.description || 'Request DTO'}
          {fields !== undefined && (
            <span className="text-muted-foreground font-sans ml-1">
              {fields.length > 0 ? `· ${fields.length} fields` : '· started, no fields yet'}
            </span>
          )}
        </button>
      ) : canEdit ? (
        <button
          type="button"
          className="block max-w-full truncate text-xs text-muted-foreground hover:text-foreground transition-colors text-left"
          onClick={() => onNavigateToContract({ type: 'dto' })}
          aria-label="Define request schema"
        >
          None defined — <span className="text-foreground underline underline-offset-2">define in Contract →</span>
        </button>
      ) : (
        <span className="block max-w-full truncate text-xs text-muted-foreground">None defined</span>
      )}
    </div>
  )
}

// ── ResourceSummary ────────────────────────────────────────────────────────────

function ResourceSummary({
  tabId,
  endpoint,
  canEdit,
  onNavigateToContract,
  onUseResponse,
}: {
  tabId: string
  endpoint: Endpoint
  canEdit: boolean
  onNavigateToContract: (target?: ContractNavigateTarget) => void
  onUseResponse?: () => void
}) {
  const resourceId = endpoint.resource_id
  const { data: resources = [] } = useResourceList(endpoint.project_id)
  const { data: fields } = useFieldListForResource(resourceId)

  const resource = resourceId ? resources.find((r) => r.id === resourceId) : null
  const parent = resource?.parent_id ? resources.find((r) => r.id === resource.parent_id) : null

  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1 truncate">
        <Layers size={10} className="shrink-0" />
        Response Resource
        {resource && <NotYetValidatedShield tabId={tabId} />}
      </span>
      {resource ? (
        <button
          type="button"
          className="flex flex-col gap-0 min-w-0 text-left"
          onClick={() => onNavigateToContract({ type: 'resource', resourceId: resource.id })}
          aria-label={canEdit ? 'Edit response resource' : 'View response resource'}
          title={`${canEdit ? 'Resource linked — click to edit' : 'Resource linked — click to view'} · ${describeResponseShape(endpoint)}`}
        >
          <span className="block max-w-full truncate text-xs text-foreground font-mono leading-tight hover:underline underline-offset-2">
            {resource.name}
            {fields !== undefined && (
              <span className="text-muted-foreground font-sans ml-1">
                · {fields.length} fields
              </span>
            )}
          </span>
          {/* The plain single object is the default and stays unsaid; only a list says so. */}
          {endpoint.response_shape !== 'single' && (
            <span className="block max-w-full truncate text-[10px] text-muted-foreground">
              {describeResponseShape(endpoint)}
            </span>
          )}
          {parent && (
            <span className="block max-w-full truncate text-[10px] text-muted-foreground">
              ↳ {parent.name}
            </span>
          )}
        </button>
      ) : canEdit ? (
        <span className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            className="block max-w-full truncate text-xs text-muted-foreground hover:text-foreground transition-colors text-left"
            onClick={() => onNavigateToContract()}
            aria-label="Link response resource"
          >
            None linked
          </button>
          {onUseResponse && (
            <button
              type="button"
              className="h-5 px-1.5 shrink-0 text-[11px] font-medium text-primary bg-primary/6 dark:bg-primary/10 hover:ring-1 hover:ring-inset hover:ring-primary/40 dark:hover:bg-primary/15 rounded-sm transition-colors inline-flex items-center gap-1"
              onClick={onUseResponse}
              title="Save this response shape as your contract?"
            >
              <ArrowRight size={11} className="shrink-0" aria-hidden="true" />
              Use this response
            </button>
          )}
        </span>
      ) : (
        <span className="block max-w-full truncate text-xs text-muted-foreground">None linked</span>
      )}
    </div>
  )
}

// ── AuthSummary ────────────────────────────────────────────────────────────────

const AUTH_TYPE_DISPLAY: Record<string, string> = {
  inherit: 'Inherited',
  none: 'None / Public',
  bearer: 'Bearer Token',
  basic: 'Basic Auth',
  api_key: 'API Key',
  oauth2: 'OAuth 2.0',
}

function AuthSummary({
  authType,
  projectDefaultAuthType,
  inheritedLabel,
  onNavigateToAuth,
  unsaved = false,
}: {
  authType: string
  projectDefaultAuthType: EndpointAuthType | null | undefined
  inheritedLabel: string | null
  onNavigateToAuth: () => void
  unsaved?: boolean
}) {
  // Resolve `inherit` with the same helper a Send uses (the area's active login), so the strip
  // names the auth type it picks up instead of a bare "Inherited" (2026-10-05 UX audit
  // UX-endpoint-auth-inherited-unresolved). Unknown until the project loads.
  const resolved = authType === 'inherit' && projectDefaultAuthType !== undefined
  const effectiveType = resolved
    ? (resolveEffectiveAuthConfig('inherit', null, projectDefaultAuthType, null)?.type ?? 'none')
    : authType
  const isProtected = effectiveType !== 'none'
  const label = resolved
    ? `${effectiveType === 'none' ? 'None' : (AUTH_TYPE_DISPLAY[effectiveType] ?? effectiveType)} · inherited`
    : (AUTH_TYPE_DISPLAY[authType] ?? authType)
  const unsavedTitle = unsaved && !resolved ? 'Not saved yet — click to edit' : undefined
  const title = unsavedTitle
    ? unsavedTitle
    : resolved
      ? inheritedLabel
        ? `Inherits ${inheritedLabel}, your active login for this endpoint — click to edit`
        : "Inherited from the project's default auth — click to edit"
      : isProtected ? 'Auth configured — click to edit' : 'Click to configure auth'
  // Accessibility: use aria-describedby so screen readers announce the type and "(unsaved)"
  const labelId = useId()
  return (
    <button
      type="button"
      className="flex flex-col gap-0.5 min-w-0 text-left"
      onClick={onNavigateToAuth}
      aria-label="Edit authentication"
      aria-describedby={labelId}
      title={title}
    >
      <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1 truncate">
        {isProtected ? <Lock size={10} className="shrink-0" /> : <Unlock size={10} className="shrink-0" />}
        Authentication
      </span>
      <span id={labelId} className={cn('block max-w-full truncate text-xs hover:underline underline-offset-2', isProtected ? 'text-yellow-700 dark:text-yellow-400' : 'text-muted-foreground')}>
        {label}
        {unsaved && <span className="text-muted-foreground"> (unsaved)</span>}
      </span>
    </button>
  )
}

// ── ContractHealthBadge ────────────────────────────────────────────────────────

/** True once a request ran for the tab, even a dispatch that failed before any response. */
function useHasAttempted(tabId: string): boolean {
  const status = useExecutionStore((s) => s.tabs[tabId]?.status)
  const response = useExecutionStore((s) => s.tabs[tabId]?.response ?? null)
  return !!response || status === 'error'
}

/** A grey shield in the Response Resource column until the first Send checks the response against it. */
function NotYetValidatedShield({ tabId }: { tabId: string }) {
  if (useHasAttempted(tabId)) return null
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label="Not yet validated"
        className="inline-flex shrink-0 items-center justify-center rounded-sm border-0 bg-transparent p-0 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Shield size={11} aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start">
        Not yet validated: Send a request to check its response against this resource
      </TooltipContent>
    </Tooltip>
  )
}

function ContractHealthBadge({ tabId, endpoint }: { tabId: string; endpoint: Endpoint }) {
  const resourceId = endpoint.resource_id
  const response = useExecutionStore((s) => s.tabs[tabId]?.response ?? null)
  const hasAttempted = useHasAttempted(tabId)
  const { violations, requestFailed, contractUnavailable, notJsonReason } = useDriftValidation(tabId, endpoint)
  const requestValidationTab = useUIStore((s) => s.requestValidationTab)

  // Before the first Send the Response Resource column carries a grey shield instead of a row.
  if (!resourceId || !hasAttempted) return null

  // A dispatch-level failure (tabExecutionStatus === 'error') never produces a response
  // object — it must still count as "attempted," not "not yet validated."
  const failureLabel = response ? String(response.status) : 'network error'

  return (
    <div className="border-t border-border/40 pt-1.5">
      {requestFailed ? (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldOff size={12} />
          <span>Request failed ({failureLabel}) — contract not evaluated</span>
        </div>
      ) : contractUnavailable ? (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldOff size={12} />
          <span>Contract not loaded — response not checked</span>
        </div>
      ) : notJsonReason ? (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldOff size={12} />
          <span>Not checked against the contract — {notJsonReason}</span>
        </div>
      ) : violations.length === 0 ? (
        <div className="flex items-center gap-1.5 text-xs text-green-700 dark:text-green-400">
          <ShieldCheck size={12} />
          <span>Response matches contract</span>
        </div>
      ) : (
        <button
          type="button"
          className="flex items-center gap-1.5 text-xs text-yellow-700 dark:text-yellow-400 hover:underline underline-offset-2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => requestValidationTab(tabId)}
          title="Open the Validation tab to see which fields drifted"
        >
          <AlertTriangle size={12} />
          <span>Drift detected: {violations.length} field{violations.length === 1 ? '' : 's'}</span>
        </button>
      )}
    </div>
  )
}

// ── EndpointDescription ────────────────────────────────────────────────────────

/** Longer than this (or more than two lines) gets the two-line clamp and a toggle; shorter reads whole. */
const DESCRIPTION_CLAMP_CHARS = 160

/** What the spec says the endpoint does (UX-sync-endpoint-descriptions): two lines, all of it on
 *  click. On a source-managed endpoint it is sync's, so it is read-only and says where it comes from. */
function EndpointDescription({ description, managed }: { description: string; managed: boolean }) {
  const [expanded, setExpanded] = useState(false)
  const long = description.length > DESCRIPTION_CLAMP_CHARS || description.split('\n').length > 2
  const text = (
    <span className={cn('whitespace-pre-line break-words', long && !expanded && 'line-clamp-2')}>
      <InlineMarkdown text={description} links={!long || expanded} />
    </span>
  )
  return (
    <div className="flex items-start gap-1.5 min-w-0 text-xs text-muted-foreground">
      <BookOpen size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span className="shrink-0 font-medium text-foreground/80">Description</span>
      <div className="min-w-0 flex flex-col gap-0.5">
        {long ? (
          <div className="min-w-0 flex flex-col gap-0.5">
            {expanded ? <div className="min-w-0">{text}</div> : null}
            <button
              type="button"
              onClick={() => setExpanded((open) => !open)}
              aria-expanded={expanded}
              className="min-w-0 text-left self-start rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring transition-colors"
            >
              {expanded ? <ChevronUp size={12} aria-hidden="true" /> : text}
              <span className="sr-only">{expanded ? 'Show less' : ' (show all)'}</span>
            </button>
          </div>
        ) : (
          <div className="min-w-0">{text}</div>
        )}
        {managed && (
          <p className="flex items-start gap-1 text-[11px] leading-snug">
            <Lock size={10} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>From OpenAPI, managed by sync: change it in the code and the next push brings it in.</span>
          </p>
        )}
      </div>
    </div>
  )
}

// ── TeamNotes ──────────────────────────────────────────────────────────────────

/** The team's note on the endpoint (ADR 038 §4): three lines, and the whole of it on click or Enter. */
function TeamNotes({ notes }: { notes: string }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <div className="flex items-start gap-1.5 min-w-0 text-xs text-muted-foreground">
      <StickyNote size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span className="shrink-0 font-medium text-foreground/80">Team notes</span>
      <button
        type="button"
        onClick={() => setExpanded((open) => !open)}
        aria-expanded={expanded}
        className="min-w-0 text-left rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring transition-colors"
      >
        <span className={cn('whitespace-pre-line break-words', !expanded && 'line-clamp-3')}>{notes}</span>
        <span className="sr-only">{expanded ? ' (show less)' : ' (show all)'}</span>
      </button>
    </div>
  )
}

// ── EndpointSummaryCard ────────────────────────────────────────────────────────

export function EndpointSummaryCard({
  endpoint,
  tabId,
  onNavigateToContract,
  onNavigateToAuth,
  projectDefaultAuthType,
  inheritedLabel = null,
  canEdit: canEditProject,
  onUseResponse,
  showAuthUnsaved = true,
}: EndpointSummaryCardProps) {
  // No "define/link" calls to action for a source-managed endpoint: its contract is read-only (ADR 038 §2).
  const managed = useIsSourceManaged(endpoint)
  const canEdit = canEditProject && !managed

  // Read the auth draft from the same store state Send and the Auth tab use,
  // so the strip shows the drafted type immediately (with "(unsaved)" until saved).
  const authDraft = useUIStore((s) => s.authDrafts[tabId])
  const authType = authDraft?.authType ?? endpoint.auth_type
  const authUnsaved = showAuthUnsaved && !!authDraft && authDraft.authType !== endpoint.auth_type

  return (
    <div className="shrink-0 border-b border-border/60 bg-muted/10 px-3 py-1.5 flex flex-col gap-1.5">
      {/* Three pillars row — wraps to a stacked layout, and truncates with an
          ellipsis instead of breaking mid-word, once a column no longer fits
          (Phase 6.2 P2-3). Metadata, not a primary interaction — kept quiet
          (softer dividers, tighter padding) so it reads as context beneath the
          endpoint's identity rather than a fourth competing toolbar row. */}
      <div className="flex flex-wrap gap-x-6 gap-y-1.5">
        <div className="min-w-0 flex-1 basis-40">
          <DTOSummary
            endpointId={endpoint.id}
            canEdit={canEdit}
            onNavigateToContract={onNavigateToContract}
          />
        </div>
        <div className="w-px self-stretch bg-border/30 shrink-0" />
        <div className="min-w-0 flex-1 basis-40">
          <ResourceSummary tabId={tabId} endpoint={endpoint} canEdit={canEdit} onNavigateToContract={onNavigateToContract} onUseResponse={onUseResponse} />
        </div>
        <div className="w-px self-stretch bg-border/30 shrink-0" />
        <div className="min-w-0 flex-1 basis-40">
          <AuthSummary
            authType={authType}
            projectDefaultAuthType={projectDefaultAuthType}
            inheritedLabel={inheritedLabel}
            onNavigateToAuth={onNavigateToAuth}
            unsaved={authUnsaved}
          />
        </div>
      </div>

      {/* What the spec says the endpoint does, then the team's notes under it (ADR 038 §4) */}
      {endpoint.description && <EndpointDescription description={endpoint.description} managed={managed} />}
      {endpoint.notes && <TeamNotes notes={endpoint.notes} />}

      {/* Contract health strip — renders nothing when no resource or no response yet */}
      <ContractHealthBadge tabId={tabId} endpoint={endpoint} />
    </div>
  )
}
