import { useState } from 'react'
import { CheckCircle2, Eye, EyeOff, KeyRound, Lock, MinusCircle, Plus, RefreshCw, Trash2, XCircle } from 'lucide-react'
import { CopyValueButton } from '@/components/CopyValueButton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useProjectIntegrations } from '@/features/projects/queries/useProjectIntegrations'
import {
  useCreateProjectIntegration,
  useDeleteIntegrationContract,
  useDeleteProjectIntegration,
  useRotateProjectIntegrationToken,
} from '@/features/projects/queries/useProjectIntegrationMutations'
import { useSourceEnvironments } from '@/features/projects/queries/useSourceEnvironments'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { ApiError, BASE_URL } from '@/lib/api'
import { toastApiError } from '@/lib/toastError'
import { formatExactTime, formatRelativeTime } from '@/lib/formatTime'
import { cn } from '@/lib/utils'
import type { IntegrationPushStatus, Project, ProjectIntegration } from '@/types/project'
import type { IntegrationContract, SourceEnvironments } from '@/types/sourceEnvironments'
import type { Endpoint } from '@/types/endpoint'

/** The URL a backend pushes its contract to (wire contract: `PUT /api/integrations/{key}/sync`). */
function syncUrl(key: string): string {
  return new URL(`${BASE_URL}/integrations/${key}/sync`, window.location.origin).toString()
}

/** A timestamp as relative text with the exact moment on hover, in a real `<time>`. */
function Time({ iso }: { iso: string }) {
  return <time dateTime={iso} title={formatExactTime(iso)}>{formatRelativeTime(iso)}</time>
}

/** Push `source` keys are the sender's snake_case; show the ones people read as words. */
function sourceLabel(name: string): string {
  return name === 'app_url' ? 'app URL' : name
}

const PUSH_STATUS: Record<IntegrationPushStatus, { label: string; Icon: typeof CheckCircle2; className: string }> = {
  applied: { label: 'Applied', Icon: CheckCircle2, className: 'text-green-700 dark:text-green-400' },
  unchanged: { label: 'No changes', Icon: MinusCircle, className: 'text-muted-foreground' },
  failed: { label: 'Failed', Icon: XCircle, className: 'text-red-700 dark:text-red-400' },
}

/** The last push that wasn't a dry run (ADR 028 §5), as text rather than its stored JSON (Rule 13):
 *  its outcome, the counts, the `source` the backend sent, and the error of a failed one. */
function LastPush({ integration }: { integration: ProjectIntegration }) {
  const status = integration.last_status ? PUSH_STATUS[integration.last_status] : undefined
  if (!status) return null

  const summary = integration.last_summary
  const source = Object.entries(integration.last_source ?? {}).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '',
  )

  return (
    <div className="mt-1 flex flex-col gap-1 rounded-md border border-border/60 bg-muted/20 px-2 py-1.5 text-[11px]">
      <p className="flex items-center gap-1.5 flex-wrap">
        <span className={cn('inline-flex items-center gap-1 font-medium', status.className)}>
          <status.Icon size={12} className="shrink-0" aria-hidden="true" />
          {status.label}
        </span>
        {summary && (
          <span className="text-muted-foreground">
            · {summary.added} added · {summary.changed} changed · {summary.removed} removed · {summary.unchanged} unchanged
          </span>
        )}
      </p>
      {source.length > 0 && (
        <div className="flex flex-wrap items-baseline gap-x-2 text-muted-foreground">
          <span id={`pushed-from-${integration.id}`}>Pushed from</span>
          <dl role="group" aria-labelledby={`pushed-from-${integration.id}`} className="flex flex-wrap gap-x-3 gap-y-0.5 min-w-0">
            {source.map(([name, value]) => (
              <div key={name} className="flex gap-1 min-w-0">
                <dt>{sourceLabel(name)}</dt>
                <dd className="font-mono text-foreground truncate max-w-60" title={value}>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {integration.last_error && (
        <p className="font-mono text-red-700 dark:text-red-400 break-words">{integration.last_error}</p>
      )}
    </div>
  )
}

/** The `source` pairs a stored contract shows (ADR 031 §7), in this order. */
const CONTRACT_SOURCE_FIELDS: { key: string; label: string }[] = [
  { key: 'sha', label: 'sha' },
  { key: 'branch', label: 'branch' },
  { key: 'app_url', label: 'app URL' },
]

function contractLabel(contract: IntegrationContract): string {
  return contract.environment?.name ?? 'Manual push'
}

/** What removing a contract marks (ADR 031 §6): the live, unmarked endpoints whose key only it has, and
 *  nothing when it is the last. `endpoints` is the project's endpoint list, when loaded. */
function removeContractDescription(
  contract: IntegrationContract,
  sources: SourceEnvironments,
  endpoints: Endpoint[] | undefined,
): string {
  const pushOf = contract.environment ? `${contract.environment.name}'s push` : 'the manual push'
  const forgets = `Postboy forgets the contract ${pushOf} stored.`
  const next = contract.environment
    ? `The ${contract.environment.name} environment and its variables stay; its next push stores a new contract.`
    : 'A push without an environment stores a new one.'
  if (sources.contracts.length === 1) {
    return `${forgets} It is the only one stored, so no endpoint is marked removed. ${next}`
  }
  const onlyHere = new Set(
    sources.endpoints.filter((e) => e.contracts.length === 1 && e.contracts[0].id === contract.id).map((e) => e.key),
  )
  if (!endpoints) {
    return `${forgets} Endpoints only it has are marked Removed from source; nothing is deleted. ${next}`
  }
  const marked = endpoints.filter((e) => e.source && !e.source.removed_at && onlyHere.has(e.source.key)).length
  const marks =
    marked === 0
      ? 'No endpoint is only in this push, so none is marked removed.'
      : `${marked} ${marked === 1 ? 'endpoint only it has is' : 'endpoints only it has are'} marked Removed from source; nothing is deleted.`
  return `${forgets} ${marks} ${next}`
}

interface SourceContractsProps {
  integration: ProjectIntegration
  projectId: string
  isOwner: boolean
}

/** Each environment's stored contract (ADR 031 §2, §7), most recently pushed first, as text (Rule 13).
 *  The owner can remove one; presence and differences in the workspace come from these. */
function SourceContracts({ integration, projectId, isOwner }: SourceContractsProps) {
  const { data: sources, isLoading, isError } = useSourceEnvironments(projectId)
  const { data: endpoints } = useEndpointList(projectId)
  const deleteContract = useDeleteIntegrationContract(projectId)
  // Kept after the dialog closes, so its text doesn't blank out during the close animation.
  const [removing, setRemoving] = useState<IntegrationContract | null>(null)
  const [confirming, setConfirming] = useState(false)
  const headingId = `contracts-${integration.id}`

  if (isLoading) return <Skeleton className="mt-1 h-8 w-full" />
  if (isError) return <p className="mt-1 text-[11px] text-destructive">Couldn&apos;t load the pushes by environment.</p>
  if (!sources || sources.contracts.length === 0) return null

  return (
    <div className="mt-1 flex flex-col gap-1">
      <p id={headingId} className="text-[11px] font-medium text-muted-foreground">Pushes by environment</p>
      <ul aria-labelledby={headingId} className="flex flex-col gap-1">
        {sources.contracts.map((contract) => {
          const label = contractLabel(contract)
          const summary = contract.summary
          const source = CONTRACT_SOURCE_FIELDS.flatMap(({ key, label: name }) => {
            const value = contract.source?.[key]
            return typeof value === 'string' && value !== '' ? [{ name, value }] : []
          })
          return (
            <li
              key={contract.id}
              className="flex items-start gap-2 rounded-md border border-border/60 bg-muted/20 px-2 py-1.5 text-[11px]"
            >
              <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                <p className="flex items-center gap-1.5 flex-wrap">
                  <span className={cn('font-medium', !contract.environment && 'italic')}>{label}</span>
                  {contract.synced_at && (
                    <span className="text-muted-foreground">· <Time iso={contract.synced_at} /></span>
                  )}
                </p>
                {summary && (
                  <p className="text-muted-foreground">
                    {summary.added} added · {summary.changed} changed · {summary.removed} removed · {summary.unchanged} unchanged
                  </p>
                )}
                {source.length > 0 && (
                  <dl aria-label={`${label} pushed from`} className="flex flex-wrap gap-x-3 gap-y-0.5 min-w-0 text-muted-foreground">
                    {source.map(({ name, value }) => (
                      <div key={name} className="flex gap-1 min-w-0">
                        <dt>{name}</dt>
                        <dd className="font-mono text-foreground truncate max-w-60" title={value}>{value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
              {isOwner && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                  onClick={() => { setRemoving(contract); setConfirming(true) }}
                  aria-label={`Remove the ${label} contract`}
                  title="Remove contract"
                >
                  <Trash2 size={12} />
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm">
              Remove the {removing ? contractLabel(removing) : ''} contract?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs">
              {removing && removeContractDescription(removing, sources, endpoints)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-8 text-xs" onClick={() => setConfirming(false)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="h-8 text-xs bg-destructive text-destructive-foreground"
              disabled={deleteContract.isPending}
              onClick={() =>
                removing &&
                deleteContract.mutate(
                  { integrationId: integration.id, contractId: removing.id },
                  {
                    onError: (error) => toastApiError(error),
                    onSettled: () => setConfirming(false),
                  },
                )
              }
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

interface IssuedTokenProps {
  integrationKey: string
  token: string
  onDone: () => void
}

/** The plain token, shown once after create/rotate — only its hash is stored (ADR 027 §4). */
function IssuedToken({ integrationKey, token, onDone }: IssuedTokenProps) {
  const [revealed, setRevealed] = useState(false)

  return (
    <div role="status" className="flex flex-col gap-2 p-3 rounded border border-border bg-muted/20">
      <p className="text-xs font-medium">
        Token for <span className="font-mono">{integrationKey}</span>
      </p>
      <p className="text-[11px] text-muted-foreground leading-relaxed">
        Copy it now — it won&apos;t be shown again. Store it as a secret in the backend that pushes its contract
        (its <span className="font-mono">.env</span> or CI variables).
      </p>
      <div className="flex items-center gap-1">
        <code className="flex-1 min-w-0 font-mono text-[11px] break-all bg-background border border-border/50 rounded px-1.5 py-1">
          {revealed ? token : `pbi_${'•'.repeat(12)}${token.slice(-4)}`}
        </code>
        <Button
          variant="ghost"
          size="icon-xs"
          className="shrink-0 text-muted-foreground hover:text-foreground"
          onClick={() => setRevealed((v) => !v)}
          aria-label={revealed ? 'Hide token' : 'Show token'}
        >
          {revealed ? <EyeOff size={12} /> : <Eye size={12} />}
        </Button>
        <CopyValueButton value={token} label="token" className="opacity-100" />
      </div>
      <div className="flex justify-end">
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  )
}

interface IntegrationRowProps {
  integration: ProjectIntegration
  projectId: string
  isOwner: boolean
  onTokenIssued: (integration: ProjectIntegration) => void
  onDeleted: (integration: ProjectIntegration) => void
}

function IntegrationRow({ integration, projectId, isOwner, onTokenIssued, onDeleted }: IntegrationRowProps) {
  const [confirming, setConfirming] = useState<'rotate' | 'delete' | null>(null)
  const rotateToken = useRotateProjectIntegrationToken(projectId)
  const deleteIntegration = useDeleteProjectIntegration(projectId)
  const url = syncUrl(integration.key)

  return (
    <>
      <div className="flex items-start gap-3 py-2">
        <KeyRound size={14} className="shrink-0 mt-0.5 text-muted-foreground" />
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <p className="text-sm font-mono font-semibold truncate" title={integration.key}>{integration.key}</p>
          <p className="text-[11px] text-muted-foreground">
            Token ending in <span className="font-mono">{integration.token_last_four}</span>
            {' · '}
            {integration.last_synced_at ? <>Last push <Time iso={integration.last_synced_at} /></> : 'No pushes yet'}
          </p>
          <div className="flex items-center gap-1 min-w-0">
            <p className="text-[11px] text-muted-foreground font-mono truncate" title={url}>
              PUT {url}
            </p>
            <CopyValueButton value={url} label={`push URL for ${integration.key}`} className="opacity-100" />
          </div>
          <LastPush integration={integration} />
          <SourceContracts integration={integration} projectId={projectId} isOwner={isOwner} />
        </div>
        {isOwner && (
          <div className="flex items-center gap-1 shrink-0">
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground hover:text-foreground"
              onClick={() => setConfirming('rotate')}
              aria-label={`Rotate token for ${integration.key}`}
              title="Rotate token"
            >
              <RefreshCw size={12} />
            </Button>
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground hover:text-destructive"
              onClick={() => setConfirming('delete')}
              aria-label={`Delete integration ${integration.key}`}
              title="Delete integration"
            >
              <Trash2 size={12} />
            </Button>
          </div>
        )}
      </div>
      <AlertDialog open={confirming === 'rotate'} onOpenChange={(o) => !o && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm">Rotate token?</AlertDialogTitle>
            <AlertDialogDescription className="text-xs">
              The current token for {integration.key} stops working immediately. Pushes fail until the backend
              uses the new token.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-8 text-xs" onClick={() => setConfirming(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="h-8 text-xs"
              disabled={rotateToken.isPending}
              onClick={() =>
                rotateToken.mutate(integration.id, {
                  onSuccess: onTokenIssued,
                  onError: (error) => toastApiError(error),
                  onSettled: () => setConfirming(null),
                })
              }
            >
              Rotate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={confirming === 'delete'} onOpenChange={(o) => !o && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm">Delete integration?</AlertDialogTitle>
            <AlertDialogDescription className="text-xs">
              Pushes with the {integration.key} key stop working. Endpoints, folders and resources it created stay
              in the project.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-8 text-xs" onClick={() => setConfirming(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="h-8 text-xs bg-destructive text-destructive-foreground"
              disabled={deleteIntegration.isPending}
              onClick={() =>
                deleteIntegration.mutate(integration.id, {
                  onSuccess: () => onDeleted(integration),
                  onError: (error) => toastApiError(error),
                  onSettled: () => setConfirming(null),
                })
              }
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

interface AddIntegrationRowProps {
  projectId: string
  onTokenIssued: (integration: ProjectIntegration) => void
}

function AddIntegrationRow({ projectId, onTokenIssued }: AddIntegrationRowProps) {
  const [key, setKey] = useState('')
  const [error, setError] = useState<string | null>(null)
  const createIntegration = useCreateProjectIntegration(projectId)

  function handleAdd() {
    const trimmed = key.trim()
    if (!trimmed) return
    setError(null)
    createIntegration.mutate(trimmed, {
      onSuccess: (integration) => {
        setKey('')
        onTokenIssued(integration)
      },
      onError: (err) => {
        if (err instanceof ApiError && err.status === 422) {
          setError(err.payload.errors?.key?.[0] ?? err.payload.message)
          return
        }
        toastApiError(err)
      },
    })
  }

  return (
    <div className="flex flex-col gap-1.5 pt-3 border-t border-border mt-2">
      <Label htmlFor="integration-key" className="text-[10px] uppercase tracking-wide text-muted-foreground">
        Add integration
      </Label>
      <div className="flex gap-2 items-center">
        <Input
          id="integration-key"
          className="h-8 text-xs font-mono"
          placeholder="e.g. billing-service"
          value={key}
          onChange={(e) => { setKey(e.target.value); setError(null) }}
          onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
          disabled={createIntegration.isPending}
          aria-invalid={error !== null}
          aria-describedby={error ? 'integration-key-error' : 'integration-key-help'}
        />
        <Button
          size="sm"
          className="h-8 px-3 text-xs shrink-0"
          onClick={handleAdd}
          disabled={!key.trim() || createIntegration.isPending}
        >
          <Plus size={12} className="mr-1" />
          Add
        </Button>
      </div>
      {error ? (
        <p id="integration-key-error" role="alert" className="text-[11px] text-destructive">{error}</p>
      ) : (
        <p id="integration-key-help" className="text-[11px] text-muted-foreground">
          The key the backend sends with each push, e.g. pms. Lowercase letters, digits and hyphens.
        </p>
      )}
    </div>
  )
}

interface IntegrationsTabProps {
  project: Project
}

export function IntegrationsTab({ project }: IntegrationsTabProps) {
  const isOwner = project.my_role === 'owner'
  const { data: integrations, isLoading, isError } = useProjectIntegrations(project.id)
  const [issued, setIssued] = useState<{ key: string; token: string } | null>(null)

  function handleTokenIssued(integration: ProjectIntegration) {
    if (integration.token) setIssued({ key: integration.key, token: integration.token })
  }

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="max-w-prose text-[11px] text-muted-foreground leading-relaxed">
        A backend can push its OpenAPI contract to this project. Postboy then creates and updates the
        project&apos;s endpoints, request schemas and resources from it. Each integration has a key that
        identifies the project and a secret token that authorizes the push. By default a push resets every
        endpoint it has to the contract, discarding edits made here; a push that sends{' '}
        <code className="font-mono">&quot;override&quot;: false</code> keeps them.
      </p>
      {!isOwner && (
        <div className="flex items-start gap-2 px-3 py-2 rounded border border-border/60 bg-muted/20 text-[11px] text-muted-foreground leading-relaxed">
          <Lock size={12} className="shrink-0 mt-0.5 text-muted-foreground" />
          <p>Only the project owner can add integrations, rotate their tokens or delete them.</p>
        </div>
      )}
      {issued && <IssuedToken integrationKey={issued.key} token={issued.token} onDone={() => setIssued(null)} />}
      {isError ? (
        <p className="text-xs text-destructive py-2">Couldn&apos;t load integrations.</p>
      ) : (integrations ?? []).length === 0 ? (
        <p className="text-xs text-muted-foreground py-2">No integrations yet.</p>
      ) : (
        <div className="flex flex-col divide-y divide-border">
          {(integrations ?? []).map((integration) => (
            <IntegrationRow
              key={integration.id}
              integration={integration}
              projectId={project.id}
              isOwner={isOwner}
              onTokenIssued={handleTokenIssued}
              onDeleted={(deleted) => setIssued((current) => (current?.key === deleted.key ? null : current))}
            />
          ))}
        </div>
      )}
      {/* One integration per project (ADR 028 §1): a push is the whole document for its project. */}
      {isOwner && integrations?.length === 0 && (
        <AddIntegrationRow projectId={project.id} onTokenIssued={handleTokenIssued} />
      )}
    </div>
  )
}
