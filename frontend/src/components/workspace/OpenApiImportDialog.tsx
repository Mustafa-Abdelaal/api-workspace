import { useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { MethodBadge } from '@/components/MethodBadge'
import { originalPathsByKey, splitChangeKey, summarizeOpenApiDocument } from '@/lib/importOpenApi'
import type { OpenApiImportBody } from '@/lib/importOpenApi'
import type { OpenApiImportTarget } from '@/features/projects/api'
import type { OpenApiImportChange, OpenApiImportChangeKind, OpenApiImportResult } from '@/types/openApiImport'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useProjectIntegrations } from '@/features/projects/queries/useProjectIntegrations'
import { useOpenApiImport, useOpenApiImportPreview } from '@/features/projects/queries/useOpenApiImport'
import { useUIStore } from '@/lib/store'
import { useImportDoneEffect } from '@/lib/sakuga/useImportDoneEffect'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'

export interface OpenApiImportFile {
  /** Identifies the selected file, so a preview is never reused for another one. */
  key: string
  body: OpenApiImportBody
}

interface OpenApiImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  file: OpenApiImportFile
}

type Phase = 'preview' | 'progress' | 'done' | 'error'

const CHANGE_GROUPS: { change: OpenApiImportChangeKind; label: string }[] = [
  { change: 'added', label: 'New' },
  { change: 'changed', label: 'Updated' },
  { change: 'removed', label: 'Removed from source' },
]

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const firstFieldError = error.payload.errors ? Object.values(error.payload.errors)[0]?.[0] : undefined
    return firstFieldError ?? error.message
  }
  return error instanceof Error ? error.message : 'Import failed'
}

/**
 * Imports an OpenAPI 3.x file through the backend importer that Source Sync's push uses (ADR 028
 * §1): a dry run previews what the import would add or update, then the import runs as the
 * signed-in user. Endpoints are matched by method and path, so importing again updates them; with
 * Override on (the default, ADR 033) it also resets them to the file, discarding edits. A project
 * with an integration has no Override choice (ADR 038 §5): its imported endpoints are managed by
 * sync, the import never writes what the team added, and the default is sent.
 */
export function OpenApiImportDialog({ open, onOpenChange, file }: OpenApiImportDialogProps) {
  const setSelectedProject = useUIStore((s) => s.setSelectedProject)
  const { data: projects = [] } = useProjectList()
  // The server returns 404 to members who may not edit (ADR 025), so they aren't offered.
  const editableProjects = projects.filter((p) => p.my_can_edit)
  const document = summarizeOpenApiDocument(file.body.spec)
  const originalPaths = originalPathsByKey(file.body.spec)

  const [phase, setPhase] = useState<Phase>('preview')
  const [destinationMode, setDestinationMode] = useState<'new' | 'existing'>('new')
  const [projectName, setProjectName] = useState(document.title ?? '')
  const [existingProjectId, setExistingProjectId] = useState('')
  const [overrideChoice, setOverride] = useState(true)
  const [result, setResult] = useState<OpenApiImportResult | null>(null)
  const [importError, setImportError] = useState<string | null>(null)

  const target: OpenApiImportTarget | null =
    destinationMode === 'existing'
      ? existingProjectId ? { mode: 'existing', projectId: existingProjectId } : null
      : { mode: 'new', name: projectName.trim() || document.title || 'OpenAPI import' }
  const integrations = useProjectIntegrations(destinationMode === 'existing' ? existingProjectId : '')
  // Known only once the project's integrations have loaded; the choice waits for them.
  const synced = destinationMode === 'existing' && (integrations.data?.length ?? 0) > 0
  const override = synced || overrideChoice
  // A new project has nothing to override, so the choice is only offered for an existing one, and
  // in a synced one an override resets nothing people can edit.
  // Nothing is called a reset until the integrations are known, so no warning flashes first.
  const resetsEdits = destinationMode === 'existing' && override && !synced && !integrations.isPending
  const preview = useOpenApiImportPreview(file.key, file.body, target, override)
  const importMutation = useOpenApiImport()
  // import-done plays when the done screen shows an import that changed something ("Already up to date" is not one).
  const doneRef = useImportDoneEffect(phase === 'done' && result?.status !== 'unchanged')

  function handleClose() {
    if (phase === 'progress') return
    onOpenChange(false)
  }

  async function handleImport() {
    if (!target) return
    setPhase('progress')
    setImportError(null)
    try {
      const imported = await importMutation.mutateAsync({ target, body: file.body, override })
      if (imported.project_id) setSelectedProject(imported.project_id)
      setResult(imported)
      setPhase('done')
      const projectDisplayName = target.mode === 'new'
        ? target.name
        : (projects.find((p) => p.id === existingProjectId)?.name ?? 'project')
      const { added, changed } = imported.summary
      const reset = resetsEdits ? imported.summary.unchanged : 0
      const parts = [added > 0 && `${added} new`, changed > 0 && `${changed} updated`].filter(Boolean).join(' and ')
      toast.success(
        imported.status === 'unchanged'
          ? `"${projectDisplayName}" already matches this file`
          : synced && added + changed === 0
            ? `"${projectDisplayName}" is up to date with this file`
          : added + changed === 0
            ? `Reset ${resetCount(reset)} in "${projectDisplayName}" to this file`
            : `Imported ${parts} endpoint${added + changed === 1 ? '' : 's'} into "${projectDisplayName}"${reset > 0 ? ` and reset ${resetCount(reset)}` : ''}`,
      )
    } catch (err) {
      setImportError(errorMessage(err))
      setPhase('error')
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      {/* Same shell as the Postman import: a flex column up to 90vh whose change list alone
          absorbs the difference, so there's one scroll region. */}
      <DialogContent
        className="sm:max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
        showCloseButton={phase !== 'progress'}
        resizable
        maximizable
      >
        <DialogHeader>
          <DialogTitle className="text-sm font-medium">Import OpenAPI Document</DialogTitle>
        </DialogHeader>

        {phase === 'preview' && (
          <div className="-mx-1 px-1 flex flex-auto min-h-0 flex-col gap-4 overflow-y-auto">
            <div className="rounded-md border border-border bg-muted/20 p-3 flex flex-col gap-2">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Detected</p>
              <p className="text-xs text-foreground">
                <span className="font-medium">{document.title ?? 'Untitled document'}</span>
                {document.version && <span className="font-mono text-muted-foreground"> · v{document.version}</span>}
                <span className="text-muted-foreground"> · OpenAPI {document.openapi}</span>
              </p>
              <div className="grid grid-cols-2 gap-2">
                <CountChip label="Operations" value={document.operationCount} />
                <CountChip label="Schemas" value={document.schemaCount} />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">Destination</Label>
              <Select value={destinationMode} onValueChange={(v) => setDestinationMode(v as 'new' | 'existing')}>
                <SelectTrigger className="h-8 text-xs" aria-label="Destination">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="new" className="text-xs">Create new project</SelectItem>
                  <SelectItem value="existing" className="text-xs">Import into existing project</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {destinationMode === 'new' && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="openapi-import-project-name" className="text-xs text-muted-foreground">
                  Project name
                </Label>
                <Input
                  id="openapi-import-project-name"
                  className="h-8 text-xs"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                />
              </div>
            )}

            {destinationMode === 'existing' && (
              <div className="flex flex-col gap-1.5">
                <Label className="text-xs text-muted-foreground">Project</Label>
                <Select
                  value={existingProjectId || '__none__'}
                  onValueChange={(v) => setExistingProjectId(v == null || v === '__none__' ? '' : v)}
                >
                  <SelectTrigger className="h-8 text-xs" aria-label="Existing project">
                    <SelectValue placeholder="Select project…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__" className="text-xs text-muted-foreground">
                      Select project…
                    </SelectItem>
                    {editableProjects.map((p) => (
                      <SelectItem key={p.id} value={p.id} className="text-xs font-mono">
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {synced ? (
                  <p className="mt-1 text-[10px] text-muted-foreground leading-snug">
                    This project syncs from code, so the endpoints in this file are managed by sync: their
                    contract, name, description and folder follow the file. The values, headers, auth and examples
                    your team added are kept.
                  </p>
                ) : (existingProjectId === '' || !integrations.isPending) && (
                <div className="mt-1 flex items-start gap-2">
                  <Checkbox
                    aria-labelledby="openapi-import-override-label"
                    aria-describedby="openapi-import-override-hint"
                    checked={override}
                    onCheckedChange={(checked) => setOverride(checked === true)}
                    className="mt-0.5"
                  />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <Label
                      id="openapi-import-override-label"
                      className="text-xs text-foreground cursor-pointer"
                      onClick={() => setOverride(!override)}
                    >
                      Override my edits
                    </Label>
                    <p id="openapi-import-override-hint" className="text-[10px] text-muted-foreground leading-snug">
                      Resets every endpoint in this file to it — names, folders, auth, bodies, headers, parameters,
                      request DTOs and Resources — even ones the file didn&apos;t change. Turn off to keep your edits.
                    </p>
                  </div>
                </div>
                )}
              </div>
            )}

            <div className="flex flex-auto min-h-56 flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">What the import will do</Label>
              {!target && (
                <p className="text-xs text-muted-foreground">Select a project to see what the import will change in it.</p>
              )}
              {target && preview.isPending && (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
                  <Loader2 size={12} className="animate-spin" />
                  Checking the file against the project…
                </p>
              )}
              {target && preview.isError && (
                <>
                  <ErrorBox title="The file can't be imported" message={errorMessage(preview.error)} />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-7 self-start text-xs"
                    onClick={() => void preview.refetch()}
                  >
                    Check again
                  </Button>
                </>
              )}
              {target && preview.data && <ChangeSummary result={preview.data} resetsEdits={resetsEdits} fill originalPaths={originalPaths} />}
            </div>

            <p className="text-[10px] text-muted-foreground leading-snug">
              Endpoints are matched by method and path, so importing this file again updates them
              instead of adding duplicates.{' '}
              {synced
                ? 'An update rewrites each endpoint\'s contract, name, description and folder from the file and keeps what your team added.'
                : resetsEdits
                ? 'Override puts every one of them back the way the file describes it.'
                : <>An update rewrites the parameters, request DTO and response Resource from the file; names,
                  auth and bodies you&apos;ve edited are kept, and so are folders you moved endpoints into (one
                  left at the project root is filed back).</>}{' '}
              Endpoints you made by hand are never touched, and a file import never removes endpoints.
            </p>
          </div>
        )}

        {phase === 'progress' && (
          <div className="flex min-h-0 items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
            <Loader2 size={12} className="animate-spin" />
            Importing…
          </div>
        )}

        {phase === 'done' && result && (
          <div className="flex flex-auto min-h-0 flex-col gap-3 overflow-y-auto group-data-[maximized]/dialog:mx-auto group-data-[maximized]/dialog:w-full group-data-[maximized]/dialog:max-w-2xl">
            <div ref={doneRef} className="flex items-center gap-2 self-start text-green-700 dark:text-green-400">
              <CheckCircle2 size={16} />
              <span className="text-sm font-medium">
                {result.status === 'unchanged' ? 'Already up to date' : 'Import complete'}
              </span>
            </div>
            <ChangeSummary result={result} resetsEdits={resetsEdits} originalPaths={originalPaths} />
            <p className="text-xs text-muted-foreground">The project has been selected in the sidebar.</p>
          </div>
        )}

        {phase === 'error' && (
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto group-data-[maximized]/dialog:mx-auto group-data-[maximized]/dialog:w-full group-data-[maximized]/dialog:max-w-2xl">
            <ErrorBox title="Import failed" message={importError} />
            <p className="text-[10px] text-muted-foreground leading-snug">
              Nothing was imported: a failed import is rolled back completely.
            </p>
          </div>
        )}

        <DialogFooter>
          {phase === 'preview' && (
            <>
              <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={handleClose}>
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-7 text-xs"
                disabled={!target || !preview.data || (destinationMode === 'new' && !projectName.trim())}
                onClick={() => void handleImport()}
              >
                Import
              </Button>
            </>
          )}
          {phase === 'error' && (
            <>
              <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={handleClose}>
                Close
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-7 text-xs"
                onClick={() => { setPhase('preview'); setImportError(null) }}
              >
                Retry
              </Button>
            </>
          )}
          {phase === 'done' && (
            <Button type="button" size="sm" className="h-7 text-xs" onClick={handleClose}>
              Close
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The import's counts and its changed endpoints grouped by change (Rule 13: never raw JSON). With
 *  Override on, the endpoints the file didn't change are reset too, and that is said up front. */
function ChangeSummary({ result, resetsEdits, fill = false, originalPaths }: { result: OpenApiImportResult; resetsEdits: boolean; fill?: boolean; originalPaths: Map<string, string> }) {
  const { summary } = result
  const reset = resetsEdits ? summary.unchanged : 0
  const groups = CHANGE_GROUPS
    .map((group) => ({ ...group, changes: result.changes.filter((c) => c.change === group.change) }))
    .filter((group) => group.changes.length > 0)

  return (
    <div className={fill ? 'flex flex-auto min-h-0 flex-col gap-2' : 'flex flex-col gap-2'}>
      <div className="grid grid-cols-3 gap-2">
        <CountChip label="New" value={summary.added} />
        <CountChip label="Updated" value={summary.changed} />
        <CountChip label={reset > 0 ? 'Reset' : 'Unchanged'} value={summary.unchanged} />
      </div>
      {reset > 0 && (result.status === 'dry_run' ? (
        <div className="flex gap-2 rounded-md bg-amber-500/10 border border-amber-500/20 p-3">
          <AlertTriangle size={14} className="text-amber-800 dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-800 dark:text-amber-400 leading-snug">
            Override is on: {resetCount(reset)} the file didn&apos;t change will be reset to it too, discarding any
            edits made in Postboy.
          </p>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {resetCount(reset)} the file didn&apos;t change {reset === 1 ? 'was' : 'were'} reset to it too.
        </p>
      ))}
      {groups.length === 0 ? (
        reset === 0 && (
          <p className="text-xs text-muted-foreground">
            Nothing to change: every endpoint in this file already matches the project.
          </p>
        )
      ) : (
        <div className={`${fill ? 'flex-auto min-h-40' : 'max-h-80'} overflow-y-auto rounded-md border border-border`}>
          {groups.map((group) => (
            <section key={group.change} aria-label={`${group.label} endpoints`}>
              <h3 className="sticky top-0 bg-muted px-3 py-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                {group.label} · {group.changes.length}
              </h3>
              <ul>
                {group.changes.map((change) => (
                  <ChangeRow key={change.key} change={change} originalPaths={originalPaths} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

function resetCount(count: number): string {
  return count === 1 ? '1 endpoint' : `${count} endpoints`
}

function ChangeRow({ change, originalPaths }: { change: OpenApiImportChange; originalPaths: Map<string, string> }) {
  const { method, path } = splitChangeKey(change.key)
  const displayPath = originalPaths.get(change.key) ?? path
  return (
    <li className="flex h-7 items-center gap-2 px-3 text-xs">
      {method ? <MethodBadge method={method} /> : <span className="w-14 shrink-0" />}
      <span className="truncate text-foreground" title={change.name}>{change.name}</span>
      <span className="ml-auto min-w-0 truncate font-mono text-[11px] text-muted-foreground" title={displayPath}>
        {displayPath}
      </span>
    </li>
  )
}

/** The import dialogs' error box: red-700 on its tint passes AA in light (red-500 doesn't), and
 *  `role="alert"` announces the one sentence that explains the failure. */
export function ErrorBox({ title, message, className }: { title: string; message: string | null; className?: string }) {
  return (
    <div role="alert" className={cn('flex gap-2 rounded-md bg-red-500/10 border border-red-500/20 p-3', className)}>
      <AlertTriangle size={14} className="text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
      <div className="flex flex-col gap-1 min-w-0">
        <p className="text-xs font-medium text-red-700 dark:text-red-400">{title}</p>
        {message && <p className="text-xs text-red-700 dark:text-red-400 break-words">{message}</p>}
      </div>
    </div>
  )
}

function CountChip({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col items-center gap-0.5 rounded border border-border bg-background p-2">
      <span className="font-mono text-sm font-semibold text-foreground">{value}</span>
      <span className="text-[10px] text-muted-foreground">{label}</span>
    </div>
  )
}
