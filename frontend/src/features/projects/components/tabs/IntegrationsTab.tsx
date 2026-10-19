import { useState, type ReactNode } from 'react'
import { CheckCircle2, Eye, EyeOff, KeyRound, Lock, MinusCircle, Plus, RefreshCw, Trash2, UserRound, XCircle } from 'lucide-react'
import { CopyValueButton } from '@/components/CopyValueButton'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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
import { useContractRemovalPreview } from '@/features/projects/queries/useContractRemovalPreview'
import { useIntegrationUserTokens } from '@/features/projects/queries/useIntegrationUserTokens'
import {
  useCreateIntegrationUserToken,
  useDeleteIntegrationUserToken,
  useRotateIntegrationUserToken,
} from '@/features/projects/queries/useIntegrationUserTokenMutations'
import { useAuthStore } from '@/lib/authStore'
import { canEditProject } from '@/lib/permissions'
import { ApiError, BASE_URL } from '@/lib/api'
import { toastApiError } from '@/lib/toastError'
import { formatExactTime, formatRelativeTime } from '@/lib/formatTime'
import { cn } from '@/lib/utils'
import type { IntegrationPushStatus, IntegrationUserToken, Project, ProjectIntegration } from '@/types/project'
import type { ContractRemovalPreview, IntegrationContract, SourceEnvironments } from '@/types/sourceEnvironments'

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
            {!!summary.deleted && ` · ${summary.deleted} deleted`}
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

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

/** What removing a contract does (ADR 031 §6, ADR 037 §5): every synced endpoint no remaining push has is
 *  permanently deleted, which the server counts in `preview`; nothing when it is the last. */
function removeContractDescription(
  contract: IntegrationContract,
  sources: SourceEnvironments,
  preview: ContractRemovalPreview | undefined,
  previewFailed: boolean,
): string {
  const pushOf = contract.environment ? `${contract.environment.name}'s push` : 'the manual push'
  const forgets = `Postboy forgets the contract ${pushOf} stored.`
  const next = contract.environment
    ? `The ${contract.environment.name} environment and its variables stay; its next push stores a new contract.`
    : 'A push without an environment stores a new one.'
  if (sources.contracts.length === 1) {
    return `${forgets} It is the only one stored, so no endpoint is deleted. ${next}`
  }
  if (previewFailed) {
    return `${forgets} Endpoints no other push has are permanently deleted; Postboy couldn't count them. ${next}`
  }
  if (!preview) return `${forgets} Counting the endpoints it deletes…`
  if (preview.deleted.length === 0) {
    return `${forgets} Every endpoint it has is in another push too, so none is deleted. ${next}`
  }
  const deletes = `${plural(preview.deleted.length, 'endpoint no other push has is', 'endpoints no other push has are')} permanently deleted, with their examples and request history; Resources and folders the sync created that nothing uses any more go too.`
  const detaches = preview.detached_steps.length === 0
    ? ''
    : ` ${plural(preview.detached_steps.length, 'Workflow step bound to them keeps', 'Workflow steps bound to them keep')} sending its own request, unlinked.`
  const logins = ' A Login Token Automation that logs in through one of them switches off until someone picks another endpoint.'
  return `${forgets} ${deletes}${detaches}${logins} ${next}`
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
  const deleteContract = useDeleteIntegrationContract(projectId)
  // Kept after the dialog closes, so its text doesn't blank out during the close animation.
  const [removing, setRemoving] = useState<IntegrationContract | null>(null)
  const [confirming, setConfirming] = useState(false)
  // A removal past the safety net needs the owner to tick it off first (ADR 037 §5).
  const [massConfirmed, setMassConfirmed] = useState(false)
  const preview = useContractRemovalPreview(projectId, integration.id, confirming && removing ? removing.id : null)
  const massDelete = preview.data?.mass_delete ?? false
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
                    {!!summary.deleted && ` · ${summary.deleted} deleted`}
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
                  onClick={() => { setRemoving(contract); setMassConfirmed(false); setConfirming(true) }}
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
              {removing && removeContractDescription(removing, sources, preview.data, preview.isError)}
              {massDelete && preview.data && (
                <span className="mt-2 block text-red-700 dark:text-red-400">
                  This deletes {preview.data.deleted.length} of the project&apos;s {preview.data.synced} synced endpoints, more than a
                  quarter of them. Check that the other pushes are complete before you remove it.
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {massDelete && preview.data && (
            <div className="flex flex-col gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                <Checkbox
                  aria-labelledby={`${headingId}-mass-delete-label`}
                  checked={massConfirmed}
                  onCheckedChange={(checked) => setMassConfirmed(checked === true)}
                />
                <Label
                  id={`${headingId}-mass-delete-label`}
                  className="text-xs text-foreground cursor-pointer"
                  onClick={() => setMassConfirmed(!massConfirmed)}
                >
                  Delete {plural(preview.data.deleted.length, 'endpoint', 'endpoints')} permanently
                </Label>
              </div>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel className="h-8 text-xs" onClick={() => setConfirming(false)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="h-8 text-xs bg-destructive text-destructive-foreground"
              disabled={deleteContract.isPending || (sources.contracts.length > 1 && preview.isPending) || (massDelete && !massConfirmed)}
              onClick={() =>
                removing &&
                deleteContract.mutate(
                  { integrationId: integration.id, contractId: removing.id, allowMassDelete: massDelete && massConfirmed },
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
  title: ReactNode
  hint: ReactNode
  token: string
  /** What the token is called in the reveal and copy buttons' names. */
  noun?: string
  onDone: () => void
}

/** A plain sync code, shown once after it is issued — only its hash is stored (ADR 027 §4, ADR 037 §2).
 *  Masked behind its prefix (`pbi_` project code, `pbu_` personal code) until revealed. */
function IssuedToken({ title, hint, token, noun = 'token', onDone }: IssuedTokenProps) {
  const [revealed, setRevealed] = useState(false)

  return (
    <div role="status" className="flex flex-col gap-2 p-3 rounded border border-border bg-muted/20">
      <p className="text-xs font-medium">{title}</p>
      <p className="text-[11px] text-muted-foreground leading-relaxed">{hint}</p>
      <div className="flex items-center gap-1">
        <code className="flex-1 min-w-0 font-mono text-[11px] break-all bg-background border border-border/50 rounded px-1.5 py-1">
          {revealed ? token : `${token.slice(0, 4)}${'•'.repeat(12)}${token.slice(-4)}`}
        </code>
        <Button
          variant="ghost"
          size="icon-xs"
          className="shrink-0 text-muted-foreground hover:text-foreground"
          onClick={() => setRevealed((v) => !v)}
          aria-label={revealed ? `Hide ${noun}` : `Show ${noun}`}
        >
          {revealed ? <EyeOff size={12} /> : <Eye size={12} />}
        </Button>
        <CopyValueButton value={token} label={noun} className="opacity-100" />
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

/** The request a developer's local run sends with their personal code (wire contract, ADR 037 §2). */
function personalPushSnippet(key: string): string {
  return [
    `PUT ${syncUrl(key)}`,
    'Authorization: Bearer <your personal code>',
    'Content-Type: application/json',
    '',
    '{ "environment": "local", "dry_run": true, "spec": <your OpenAPI document> }',
  ].join('\n')
}

type PersonalCodeAction = { kind: 'rotate' | 'revoke'; code: IntegrationUserToken }

interface PersonalCodesProps {
  integration: ProjectIntegration
  project: Project
}

/** Personal sync codes (ADR 037 §2): your own code, for members who may edit the project, and for the
 *  owner every other member's code row (never the secret) with a revoke. */
function PersonalCodes({ integration, project }: PersonalCodesProps) {
  const isOwner = project.my_role === 'owner'
  const currentUserId = useAuthStore((s) => s.user?.id)
  const canEdit = canEditProject(project)
  const { data: codes, isLoading, isError } = useIntegrationUserTokens(project.id, integration.id)
  const createCode = useCreateIntegrationUserToken(project.id, integration.id)
  const rotateCode = useRotateIntegrationUserToken(project.id, integration.id)
  const deleteCode = useDeleteIntegrationUserToken(project.id, integration.id)
  const [issued, setIssued] = useState<string | null>(null)
  // Kept after the dialog closes, so its text doesn't blank out during the close animation.
  const [action, setAction] = useState<PersonalCodeAction | null>(null)
  const [confirming, setConfirming] = useState(false)

  // Anyone but the owner gets only their own row back, so for them every row is theirs.
  const own = codes?.find((code) => !isOwner || code.user.id === currentUserId)
  const others = isOwner ? (codes ?? []).filter((code) => code !== own) : []

  function handleIssued(code: IntegrationUserToken) {
    if (code.token) setIssued(code.token)
  }

  function confirm(next: PersonalCodeAction) {
    setAction(next)
    setConfirming(true)
  }

  const isMine = action !== null && action.code.id === own?.id
  const dialogTitle = !action
    ? ''
    : action.kind === 'rotate'
      ? 'Rotate your personal code?'
      : isMine
        ? 'Revoke your personal code?'
        : `Revoke ${action.code.user.name}'s personal code?`
  const dialogDescription = !action
    ? ''
    : action.kind === 'rotate'
      ? 'Your current personal code stops working immediately. Local pushes fail until they use the new code.'
      : isMine
        ? 'Pushes with your personal code stop working immediately. You can generate a new one at any time.'
        : `Pushes with ${action.code.user.name}'s personal code stop working immediately. They can generate a new one while they may edit the project.`

  return (
    <section aria-labelledby={`personal-codes-${integration.id}`} className="flex flex-col gap-2 pt-3 border-t border-border">
      <div className="flex flex-col gap-0.5">
        <h3 id={`personal-codes-${integration.id}`} className="text-xs font-semibold">Personal codes</h3>
        <p className="max-w-prose text-[11px] text-muted-foreground leading-relaxed">
          A personal code pushes your local work as you, so Postboy knows who pushed. It pushes only to your own{' '}
          <span className="font-mono">local</span> environment; deployments keep using the project&apos;s token. For
          now a personal push is a preview: send <code className="font-mono">&quot;dry_run&quot;: true</code>, since
          private local environments aren&apos;t available yet.
        </p>
      </div>

      {isLoading ? (
        <Skeleton className="h-10 w-full" />
      ) : isError ? (
        <p className="text-[11px] text-destructive">Couldn&apos;t load personal codes.</p>
      ) : (
        <>
          {canEdit || own ? (
            <div className="flex flex-col gap-2 rounded-md border border-border/60 bg-muted/20 px-3 py-2">
              <div className="flex items-start gap-2">
                <UserRound size={14} className="shrink-0 mt-0.5 text-muted-foreground" aria-hidden="true" />
                <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <p className="text-xs font-medium">Your personal code</p>
                  <p className="text-[11px] text-muted-foreground">
                    {own ? (
                      <>
                        Code ending in <span className="font-mono">{own.token_last_four}</span>
                        {' · '}
                        {own.last_used_at ? <>Last used <Time iso={own.last_used_at} /></> : 'Not used yet'}
                      </>
                    ) : (
                      'You have no personal code yet.'
                    )}
                  </p>
                </div>
                {own ? (
                  <div className="flex items-center gap-1 shrink-0">
                    {canEdit && (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        className="text-muted-foreground hover:text-foreground"
                        onClick={() => confirm({ kind: 'rotate', code: own })}
                        aria-label="Rotate your personal code"
                        title="Rotate personal code"
                      >
                        <RefreshCw size={12} />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => confirm({ kind: 'revoke', code: own })}
                      aria-label="Revoke your personal code"
                      title="Revoke personal code"
                    >
                      <Trash2 size={12} />
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    className="h-7 px-3 text-xs shrink-0"
                    disabled={createCode.isPending}
                    onClick={() => createCode.mutate(undefined, { onSuccess: handleIssued, onError: (error) => toastApiError(error) })}
                  >
                    <KeyRound size={12} className="mr-1" />
                    Generate personal code
                  </Button>
                )}
              </div>
              {issued && (
                <IssuedToken
                  title="Your personal code"
                  hint={
                    <>
                      Copy it now — it won&apos;t be shown again. Keep it in your local{' '}
                      <span className="font-mono">.env</span>, never in shared CI variables.
                    </>
                  }
                  token={issued}
                  noun="personal code"
                  onDone={() => setIssued(null)}
                />
              )}
              {own && !canEdit && (
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  You can&apos;t edit this project right now, so your code stops working while that lasts. Revoke it if
                  you no longer need it.
                </p>
              )}
              {own && canEdit && (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] text-muted-foreground">Push from your machine with:</p>
                    <CopyValueButton
                      value={personalPushSnippet(integration.key)}
                      label="personal push request"
                      className="opacity-100"
                      iconSize={12}
                    />
                  </div>
                  <pre className="font-mono text-[11px] whitespace-pre-wrap break-all bg-background border border-border/50 rounded px-1.5 py-1">
                    {personalPushSnippet(integration.key)}
                  </pre>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-start gap-2 px-3 py-2 rounded border border-border/60 bg-muted/20 text-[11px] text-muted-foreground leading-relaxed">
              <Lock size={12} className="shrink-0 mt-0.5 text-muted-foreground" />
              <p>Members who can edit this project can generate a personal code.</p>
            </div>
          )}

          {isOwner && (
            <div className="flex flex-col gap-1">
              <p id={`member-codes-${integration.id}`} className="text-[11px] font-medium text-muted-foreground">
                Members&apos; personal codes
              </p>
              {others.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">No other member has a personal code.</p>
              ) : (
                <ul aria-labelledby={`member-codes-${integration.id}`} className="flex flex-col gap-1">
                  {others.map((code) => (
                    <li
                      key={code.id}
                      className="flex items-center gap-2 rounded-md border border-border/60 bg-muted/20 px-2 py-1.5 text-[11px]"
                    >
                      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <p className="font-medium truncate" title={code.user.email}>{code.user.name}</p>
                        <p className="text-muted-foreground">
                          Code ending in <span className="font-mono">{code.token_last_four}</span>
                          {' · '}
                          {code.last_used_at ? <>Last used <Time iso={code.last_used_at} /></> : 'Not used yet'}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => confirm({ kind: 'revoke', code })}
                        aria-label={`Revoke ${code.user.name}'s personal code`}
                        title="Revoke personal code"
                      >
                        <Trash2 size={12} />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm">{dialogTitle}</AlertDialogTitle>
            <AlertDialogDescription className="text-xs">{dialogDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-8 text-xs" onClick={() => setConfirming(false)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={cn('h-8 text-xs', action?.kind === 'revoke' && 'bg-destructive text-destructive-foreground')}
              disabled={rotateCode.isPending || deleteCode.isPending}
              onClick={() => {
                if (!action) return
                const settled = { onError: (error: Error) => toastApiError(error), onSettled: () => setConfirming(false) }
                if (action.kind === 'rotate') {
                  rotateCode.mutate(action.code.id, { ...settled, onSuccess: handleIssued })
                } else {
                  deleteCode.mutate(action.code.id, {
                    ...settled,
                    onSuccess: () => {
                      if (isMine) setIssued(null)
                    },
                  })
                }
              }}
            >
              {action?.kind === 'rotate' ? 'Rotate' : 'Revoke'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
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
        identifies the project and a secret token that authorizes the push. The endpoints it brings in are
        managed by sync: every push writes their contract, name, description and folder from the code, and
        keeps the values, headers, auth and examples your team adds here. A push that sends{' '}
        <code className="font-mono">&quot;override&quot;: false</code> rewrites only the contract parts that changed.
      </p>
      {!isOwner && (
        <div className="flex items-start gap-2 px-3 py-2 rounded border border-border/60 bg-muted/20 text-[11px] text-muted-foreground leading-relaxed">
          <Lock size={12} className="shrink-0 mt-0.5 text-muted-foreground" />
          <p>Only the project owner can add integrations, rotate their tokens or delete them.</p>
        </div>
      )}
      {issued && (
        <IssuedToken
          title={<>Token for <span className="font-mono">{issued.key}</span></>}
          hint={
            <>
              Copy it now — it won&apos;t be shown again. Store it as a secret in the backend that pushes its contract
              (its <span className="font-mono">.env</span> or CI variables).
            </>
          }
          token={issued.token}
          onDone={() => setIssued(null)}
        />
      )}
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
      {(integrations ?? []).map((integration) => (
        <PersonalCodes key={integration.id} integration={integration} project={project} />
      ))}
      {/* One integration per project (ADR 028 §1): a push is the whole document for its project. */}
      {isOwner && integrations?.length === 0 && (
        <AddIntegrationRow projectId={project.id} onTokenIssued={handleTokenIssued} />
      )}
    </div>
  )
}
