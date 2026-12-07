import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  allEndpointIds,
  buildImportPlan,
  collectionAuthChanges,
  collectionDescriptionChanges,
  detectFileType,
  executeImport,
  filterImportPlan,
  planCounts,
} from '@/lib/importPostman'
import type { ImportPlan, ImportResult } from '@/lib/importPostman'
import type { AuthConfig } from '@/lib/authInjector'
import { PostmanImportTree } from '@/components/workspace/PostmanImportTree'
import { EnrichSyncedPreview, LeftOutList, NotBroughtOverLine } from '@/components/workspace/EnrichSyncedPreview'
import { EnrichLeftOutStep } from '@/components/workspace/EnrichLeftOutStep'
import { executeEnrich, leftOutRequests, matchPostmanRequests, notBroughtOver } from '@/lib/enrichPostman'
import type { EnrichPair, EnrichResult, LeftOutRequest, NotBroughtOver } from '@/lib/enrichPostman'
import { ImportChangesReport } from '@/components/workspace/ImportChangesReport'
import { useImportDoneEffect } from '@/lib/sakuga/useImportDoneEffect'
import { ProgressAnnouncement } from '@/components/workspace/ProgressAnnouncement'
import { ImportProgressLine } from '@/components/workspace/ImportProgressLine'
import { ErrorBox, OpenApiImportDialog, type OpenApiImportFile } from '@/components/workspace/OpenApiImportDialog'
import { toOpenApiImportBody } from '@/lib/importOpenApi'
import { useProjectList, projectsQueryKey } from '@/features/projects/queries/useProjectList'
import { useProjectIntegrations } from '@/features/projects/queries/useProjectIntegrations'
import { editableProjects, preselectProject } from '@/lib/importDestination'
import type { Project } from '@/types/project'
import { endpointListQueryKey, useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { projectVariableQueryKey } from '@/features/variables/queries/useProjectVariables'
import { environmentListQueryKey } from '@/features/variables/queries/useEnvironments'
import { globalVariableQueryKey, variableOverrideQueryKey } from '@/features/variables/queries/usePersonalVariables'
import { useUIStore, setChosenNoEnvironment } from '@/lib/store'
import { describeJsonParseFailure } from '@/lib/importFileErrors'

type Phase = 'preview' | 'progress' | 'done' | 'error'

interface ImportPreviewDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialFiles: File[] | null
  /** Lets the user go back and pick another file when the chosen one can't be imported. */
  onChooseAnother?: () => void
}

export function ImportPreviewDialog({ open, onOpenChange, initialFiles, onChooseAnother }: ImportPreviewDialogProps) {
  const queryClient = useQueryClient()
  const setSelectedProject = useUIStore((s) => s.setSelectedProject)
  const setActiveEnvironment = useUIStore((s) => s.setActiveEnvironment)
  const openTab = useUIStore((s) => s.openTab)
  const { data: projects = [] } = useProjectList()
  // Only editable projects are offered as an existing-project destination (OpenApiImportDialog does the same).
  const editable = editableProjects(projects)

  const [phase, setPhase] = useState<Phase>('preview')
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [selectedEndpointIds, setSelectedEndpointIds] = useState<Set<string> | null>(null)
  const [parseError, setParseError] = useState<string | null>(null)
  const [projectName, setProjectName] = useState('')
  const [destinationMode, setDestinationMode] = useState<'new' | 'existing'>('new')
  const [existingProjectId, setExistingProjectId] = useState<string>('')
  const [progressLines, setProgressLines] = useState<string[]>([])
  const [result, setResult] = useState<ImportResult | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [createResources, setCreateResources] = useState(false)
  const [skipDuplicateEndpoints, setSkipDuplicateEndpoints] = useState(true)
  // An OpenAPI file goes to the backend importer instead of the Postman plan (ADR 028 §1).
  const [openApiFile, setOpenApiFile] = useState<OpenApiImportFile | null>(null)

  // "Enrich synced endpoints" (ADR 038 §6): into a project with an integration, the import adds the
  // collection's examples, values and descriptions to the matching synced endpoints instead of creating copies.
  const [enrichOn, setEnrichOn] = useState(true)
  const [enrichPicks, setEnrichPicks] = useState<Record<string, string>>({})
  const [enrichResult, setEnrichResult] = useState<EnrichResult | null>(null)
  /** Matched requests the user unticked. */
  const [enrichSkipped, setEnrichSkipped] = useState<Set<string>>(new Set())
  /** What the finished enrich left out and did not bring over, kept for the done screen. */
  const [enrichSummary, setEnrichSummary] = useState<{ leftOut: LeftOutRequest[]; notBrought: NotBroughtOver[] } | null>(null)

  const progressRef = useRef<HTMLDivElement>(null)
  // import-done plays when the done screen appears (only a finished import reaches it).
  const doneRef = useImportDoneEffect(phase === 'done')

  // Parse files as soon as the dialog opens with files
  useEffect(() => {
    if (!open || !initialFiles?.length) return
    const fileArray = initialFiles
    // Reset prior parse state before re-parsing — safe because this only runs when
    // `initialFiles` changes (i.e., a new file selection for a new dialog open)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPlan(null)
    setParseError(null)
    setOpenApiFile(null)

    Promise.all(fileArray.map((f) => f.text()))
      .then((texts) => {
        const parsed: unknown[] = []
        for (let i = 0; i < texts.length; i++) {
          try {
            parsed.push(JSON.parse(texts[i]) as unknown)
          } catch (parseErr) {
            setParseError(describeJsonParseFailure(fileArray[i].name, texts[i], parseErr))
            return
          }
        }

        const openApiIndex = parsed.findIndex((p) => toOpenApiImportBody(p) !== null)
        if (openApiIndex !== -1) {
          const f = fileArray[openApiIndex]
          setOpenApiFile({ key: `${f.name}:${f.size}:${f.lastModified}`, body: toOpenApiImportBody(parsed[openApiIndex])! })
          return
        }
        let collectionJson: unknown = null
        // Environment and globals files, any number of them, alone or with a collection.
        const variableFiles: unknown[] = []

        for (const p of parsed) {
          const kind = detectFileType(p)
          if (kind === 'collection') collectionJson = p
          else if (kind === 'environment' || kind === 'globals') variableFiles.push(p)
        }

        if (!collectionJson && variableFiles.length === 0) {
          const names = fileArray.map((f) => f.name).join(', ')
          setParseError(`${names} ${fileArray.length === 1 ? "isn't" : "aren't"} a Postman Collection v2.0 or v2.1, environment, globals or OpenAPI 3.x file. Export your collection as v2.0 or v2.1, or choose an OpenAPI 3.x JSON document.`)
          return
        }

        const built = buildImportPlan(collectionJson, variableFiles)
        setPlan(built)
        setSelectedEndpointIds(allEndpointIds(built))
        setProjectName(built.collectionName ?? '')
        // Environment files on their own most likely belong to a project the user already has.
        if (built.collectionName === null) {
          setDestinationMode('existing')
          setExistingProjectId(preselectProject(useUIStore.getState().selectedProjectId, queryClient.getQueryData<Project[]>(projectsQueryKey)))
        }
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : 'Failed to parse the selected file(s)'
        setParseError(msg)
      })
  }, [open, initialFiles])

  const counts = plan ? planCounts(plan) : null
  const hasCollection = plan?.collectionName != null
  // Whether the destination has an integration decides between enriching and creating, so Import waits for the
  // answer: a pending or failed list must not fall back to creating a manual copy of every synced endpoint.
  const syncTargetId = hasCollection && destinationMode === 'existing' ? existingProjectId : ''
  const integrations = useProjectIntegrations(syncTargetId)
  const integrationsPending = syncTargetId !== '' && !integrations.isSuccess
  const enrichApplicable = syncTargetId !== '' && integrations.isSuccess && (integrations.data?.length ?? 0) > 0
  const enriching = enrichApplicable && enrichOn
  const endpointQuery = useEndpointList(enriching ? existingProjectId : '')
  const targetEndpoints = endpointQuery.data
  const enrichMatches = useMemo(
    () => (enriching && plan && targetEndpoints ? matchPostmanRequests(plan, targetEndpoints) : null),
    [enriching, plan, targetEndpoints],
  )
  const enrichPairs: EnrichPair[] = (enrichMatches ?? []).flatMap((m): EnrichPair[] => {
    if (m.kind === 'matched') return enrichSkipped.has(m.planId) ? [] : [{ planId: m.planId, endpointId: m.endpoint.id }]
    const picked = m.kind === 'ambiguous' ? enrichPicks[m.planId] : undefined
    // Only a choice that is still one of this request's candidates counts.
    return m.kind === 'ambiguous' && picked && m.candidates.some((c) => c.id === picked) ? [{ planId: m.planId, endpointId: picked }] : []
  })

  /** Turning enrich off preselects the requests it would have left out, so the plain import adds just those. */
  function changeEnrich(on: boolean) {
    setEnrichOn(on)
    if (on || !plan || !enrichMatches) return
    const leftOut = new Set(enrichMatches.filter((m) => !enrichPairs.some((pair) => pair.planId === m.planId)).map((m) => m.planId))
    setSelectedEndpointIds(leftOut.size > 0 ? leftOut : allEndpointIds(plan))
  }
  // Only Global variables belong to no project.
  const needsProject = hasCollection || (plan?.environments.length ?? 0) > 0
  const hasSelectableContent = (plan?.endpoints.length ?? 0) > 0
  const nothingSelected = hasSelectableContent && (selectedEndpointIds?.size ?? 0) === 0
  // What the import drops or changes, for the selected requests only (UX-import-silent-changes).
  const selectedPlan = plan && selectedEndpointIds ? filterImportPlan(plan, selectedEndpointIds) : null
  const importLabel = enriching
    ? 'Enrich'
    : hasCollection && selectedPlan && selectedPlan.endpoints.length > 0
      ? `Import ${selectedPlan.endpoints.length} request${selectedPlan.endpoints.length === 1 ? '' : 's'}`
      : 'Import'
  const changes = selectedPlan
    ? [...selectedPlan.changes, ...collectionAuthChanges(selectedPlan, destinationMode), ...collectionDescriptionChanges(selectedPlan, destinationMode)]
    : []
  const selectedEnvironmentName =
    result?.environments.find((env) => env.id === result.selectedEnvironmentId)?.name ?? null
  const createdEnvironmentNames = result?.environments.filter((env) => env.created).map((env) => env.name) ?? []
  const matchedEnvironmentNames = result?.environments.filter((env) => !env.created).map((env) => env.name) ?? []

  // Ends the import on something opened instead of a selected-but-empty project
  // (2026-08-20 UX audit §19-5) — reuses the same `openTab` call every other endpoint
  // entry point already goes through (e.g. FolderTreePanel's global-search select).
  function handleOpenFirstEndpoint() {
    if (!result?.firstEndpointId || result.projectId === null) return
    openTab({
      type: 'endpoint',
      id: result.firstEndpointId,
      endpointId: result.firstEndpointId,
      projectId: result.projectId,
    })
    handleClose()
  }

  function handleClose() {
    if (phase === 'progress') return
    onOpenChange(false)
    setTimeout(() => {
      // Reset all state after dialog animation
      setPlan(null)
      setSelectedEndpointIds(null)
      setParseError(null)
      setProjectName('')
      setDestinationMode('new')
      setExistingProjectId('')
      setProgressLines([])
      setResult(null)
      setImportError(null)
      setCreateResources(false)
      setSkipDuplicateEndpoints(true)
      setEnrichOn(true)
      setEnrichPicks({})
      setEnrichResult(null)
      setEnrichSkipped(new Set())
      setEnrichSummary(null)
      setOpenApiFile(null)
      setPhase('preview')
    }, 200)
  }

  async function handleImport() {
    if (!plan || !selectedEndpointIds) return
    setPhase('progress')
    setProgressLines([])
    setImportError(null)

    const destination = !needsProject
      ? null
      : destinationMode === 'new'
        ? { mode: 'new' as const, name: projectName.trim() || plan.collectionName || '' }
        : { mode: 'existing' as const, projectId: existingProjectId }

    if (enriching) {
      if (enrichMatches) {
        setEnrichSummary({
          leftOut: leftOutRequests(plan, enrichMatches, enrichPicks, enrichSkipped),
          notBrought: notBroughtOver(plan, enrichPairs.map((pair) => pair.planId)),
        })
      }
      try {
        const targetProject = projects.find((p) => p.id === existingProjectId)
        const enriched = await executeEnrich(
          plan,
          enrichPairs,
          existingProjectId,
          (label, done, total) => {
            setProgressLines((prev) => [...prev, `[${done}/${total}] ${label}`])
          },
          { type: targetProject?.default_auth_type ?? null, config: (targetProject?.default_auth_config ?? null) as AuthConfig | null },
        )
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: endpointListQueryKey(existingProjectId) }),
          queryClient.invalidateQueries({ queryKey: ['examples'] }),
        ])
        setSelectedProject(existingProjectId)
        setEnrichResult(enriched)
        setPhase('done')
        const name = projects.find((p) => p.id === existingProjectId)?.name ?? 'project'
        toast.success(`Enriched ${enriched.enrichedCount} synced endpoint${enriched.enrichedCount === 1 ? '' : 's'} in "${name}"`)
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Import failed')
        setPhase('error')
      }
      return
    }

    try {
      const importResult = await executeImport(
        filterImportPlan(plan, selectedEndpointIds),
        destination,
        (label, done, total) => {
          setProgressLines((prev) => [...prev, `[${done}/${total}] ${label}`])
          requestAnimationFrame(() => {
            const el = progressRef.current
            if (el && typeof el.scrollTo === 'function') {
              el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
            }
          })
        },
        {
          createResources,
          skipDuplicateEndpoints: destinationMode === 'existing' && skipDuplicateEndpoints,
        },
      )

      await queryClient.invalidateQueries({ queryKey: projectsQueryKey })
      await queryClient.invalidateQueries({ queryKey: globalVariableQueryKey })
      const importedProjectId = importResult.projectId
      if (importedProjectId !== null) {
        // The import adds variables (collection variables, environments, empty {{placeholder}} keys)
        // that a Variables panel already open on this project would otherwise not show.
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: projectVariableQueryKey(importedProjectId) }),
          // Refetched even when nothing shows it: the top bar drops a selected environment its
          // cached list doesn't have, and the import selects one it may have just created.
          queryClient.invalidateQueries({ queryKey: environmentListQueryKey(importedProjectId), refetchType: 'all' }),
          queryClient.invalidateQueries({ queryKey: ['environment-variables'] }),
          queryClient.invalidateQueries({ queryKey: variableOverrideQueryKey(importedProjectId) }),
        ])
        setSelectedProject(importedProjectId)
        if (importResult.selectedEnvironmentId !== null) {
          setChosenNoEnvironment(importedProjectId, false)
          setActiveEnvironment(importResult.selectedEnvironmentId)
        }
      }
      setResult(importResult)
      setPhase('done')
      const projectDisplayName = destinationMode === 'new'
        ? (projectName.trim() || plan.collectionName)
        : (projects.find(p => p.id === existingProjectId)?.name ?? 'project')
      const skipped = importResult.skippedEndpointCount
      const environmentCount = importResult.environments.length
      toast.success(
        plan.collectionName !== null
          ? `Imported ${importResult.endpointCount} endpoints into "${projectDisplayName}"` +
              (skipped > 0 ? ` — skipped ${skipped} duplicate${skipped === 1 ? '' : 's'}` : '')
          : environmentCount > 0
            ? `Imported ${environmentCount} environment${environmentCount === 1 ? '' : 's'} into "${projectDisplayName}"`
            : 'Imported your Global variables',
      )
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Import failed'
      setImportError(msg)
      setPhase('error')
    }
  }

  if (openApiFile) {
    return <OpenApiImportDialog key={openApiFile.key} open={open} onOpenChange={() => handleClose()} file={openApiFile} />
  }


  // Maximized, a collection preview splits into two columns: the settings on the left and the
  // collection tree with "What changes" on the right, where the tree fills the height. The
  // three wrappers are `contents` otherwise, so the normal single-column order is unchanged.
  const split = !enriching && hasCollection
  const splitGrid = split
    ? 'group-data-[maximized]/dialog:grid group-data-[maximized]/dialog:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] group-data-[maximized]/dialog:grid-rows-[auto_1fr]'
    : ''
  const settingsTop = split ? 'group-data-[maximized]/dialog:flex group-data-[maximized]/dialog:col-start-1 group-data-[maximized]/dialog:row-start-1' : ''
  const settingsBottom = split ? 'group-data-[maximized]/dialog:flex group-data-[maximized]/dialog:col-start-1 group-data-[maximized]/dialog:row-start-2' : ''
  const previewColumn = split
    ? 'group-data-[maximized]/dialog:flex group-data-[maximized]/dialog:col-start-2 group-data-[maximized]/dialog:row-start-1 group-data-[maximized]/dialog:row-span-2 group-data-[maximized]/dialog:min-h-0'
    : ''

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      {/* Flex column, not DialogContent's default grid: the dialog grows with its content up
          to 90vh (or whatever size it's dragged/maximized to) and the collection tree alone
          absorbs the difference, so there's one scroll region — the tree list — instead of
          the dialog and the tree both scrolling. A grid item's min-content width also let a
          long endpoint URL widen the whole dialog into a horizontal scroll. */}
      <DialogContent
        className="sm:max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
        showCloseButton={phase !== 'progress'}
        resizable
        maximizable
      >
        <DialogHeader>
          <DialogTitle className="text-sm font-medium">
            {!plan
              ? 'Import'
              : hasCollection
                ? (enriching ? 'Enrich synced endpoints from Postman' : 'Import Postman Collection')
                : plan.environments.length > 0
                  ? 'Import Postman Environments'
                  : 'Import Postman Globals'}
          </DialogTitle>
        </DialogHeader>

        {/* Parse error */}
        {parseError && (
          <ErrorBox title="The file can't be imported" message={parseError} className="min-h-0 overflow-y-auto" />
        )}

        {/* Preview phase */}
        {!parseError && plan && (phase === 'preview') && (
          // Scrolls only as a last resort, once the tree has shrunk to its own min height
          // on a short window. Every other phase's body gets the same `min-h-0
          // overflow-y-auto` so the footer stays reachable in a dialog dragged small. `-mx-1 px-1` keeps edge controls' focus rings inside the
          // scroll container's clip box.
          <div className={`-mx-1 px-1 flex flex-auto min-h-0 flex-col gap-4 overflow-y-auto ${splitGrid}`}>
            <div className={`contents flex-col gap-4 ${settingsTop}`}>
            {hasCollection && (
            <div className="rounded-md border border-border bg-muted/20 p-3 flex flex-col gap-2">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Detected</p>
              <div className="grid grid-cols-4 gap-2">
                <CountChip label="Folders" value={counts!.folders} />
                <CountChip label="Endpoints" value={counts!.endpoints} />
                <CountChip label="Examples" value={counts!.examples} />
                <CountChip label="Variables" value={counts!.variables} />
              </div>
              {plan!.folders.length > 0 && (
                <p className="text-[10px] text-muted-foreground">
                  Nested up to {maxFolderDepth(plan!)} level{maxFolderDepth(plan!) === 1 ? '' : 's'} deep
                  {plan!.flattenedFolderCount === 0
                    ? ' — the full folder structure is preserved, nothing is flattened.'
                    : '.'}
                </p>
              )}
            </div>
            )}

            {enriching && (plan.environments.length > 0 || plan.globalVariables.length > 0) && (
              <p className="text-[10px] text-muted-foreground leading-snug">
                Environment and globals files are not imported while enriching. Import the environment and globals files
                on their own afterwards.
              </p>
            )}

            {!enriching && (plan.environments.length > 0 || plan.globalVariables.length > 0) && (
              <div className="rounded-md border border-border bg-muted/20 p-3 flex flex-col gap-2">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  {plan.environments.length === 0 ? 'Globals' : plan.globalVariables.length === 0 ? 'Environments' : 'Environments and globals'}
                </p>
                <ul className="flex flex-col gap-1" aria-label="Environment and globals files">
                  {plan.environments.map((env, i) => (
                    <li key={i} className="flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0 truncate text-foreground">{env.name}</span>
                      <span className="shrink-0 text-muted-foreground">
                        {pluralize(env.variables.length, 'variable')}
                        {secretCount(env.variables) > 0 && ` · ${secretCount(env.variables)} secret`}
                      </span>
                    </li>
                  ))}
                  {plan.globalVariables.length > 0 && (
                    <li className="flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0 truncate text-foreground">Globals</span>
                      <span className="shrink-0 text-muted-foreground">
                        {pluralize(plan.globalVariables.length, 'variable')} → your Global variables
                      </span>
                    </li>
                  )}
                </ul>
                <p className="text-[10px] text-muted-foreground leading-snug">
                  {plan.environments.length > 0
                    ? `An environment the project already has with the same name is updated: only variables with no value are filled in, nothing is overwritten. ${plan.environments.length === 1 ? 'It is' : 'The first one is'} selected for you after the import.`
                    : 'Only Global variables with no value are filled in, nothing is overwritten.'}
                </p>
                {plan.hostVariable !== null && (
                  <p className="text-[10px] text-muted-foreground leading-snug">
                    Each environment's host goes into <span className="font-mono">{`{{${plan.hostVariable}}}`}</span>, and the
                    Base URL becomes <span className="font-mono">{plan.baseUrl}</span> — so Send uses the selected
                    environment's host{destinationMode === 'existing' ? " (an existing project's Base URL changes only while it's empty)" : ''}.
                  </p>
                )}
                {plan.environments.some((env) => secretCount(env.variables) > 0) && (
                  <p className="text-[10px] text-muted-foreground leading-snug">
                    Secret values become your personal overrides for their environment — your
                    teammates get the variable, not your value.
                  </p>
                )}
              </div>
            )}
            </div>

            <div className={`contents flex-col gap-4 ${previewColumn}`}>
            {!enriching && hasSelectableContent && selectedEndpointIds && (
              <div className="flex flex-auto min-h-40 group-data-[maximized]/dialog:min-h-[60vh] flex-col gap-1.5">
                <Label className="text-xs text-muted-foreground">Select content to import</Label>
                <PostmanImportTree
                  folders={plan.folders}
                  endpoints={plan.endpoints}
                  selectedIds={selectedEndpointIds}
                  onChange={setSelectedEndpointIds}
                  fill
                />
              </div>
            )}

            {hasCollection && !enriching && (
              <ImportChangesReport heading="What changes" collectionName={plan.collectionName ?? ''} changes={changes} folders={plan.folders} />
            )}
            </div>

            <div className={`contents flex-col gap-4 ${settingsBottom}`}>
            {plan.flattenedFolderCount > 0 && (
              <div className="flex gap-2 rounded-md bg-amber-500/10 border border-amber-500/20 p-3">
                <AlertTriangle size={14} className="text-amber-800 dark:text-amber-400 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-800 dark:text-amber-400 leading-snug">
                  {plan.flattenedFolderCount} folder{plan.flattenedFolderCount === 1 ? '' : 's'} nested beyond the
                  20-level limit {plan.flattenedFolderCount === 1 ? 'was' : 'were'} flattened into its deepest allowed
                  parent — its requests import fine, just one level shallower than the original collection.
                </p>
              </div>
            )}

            {needsProject && (
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">Destination</Label>
              <Select
                value={destinationMode}
                onValueChange={(v) => setDestinationMode(v as 'new' | 'existing')}
              >
                <SelectTrigger className="h-8 text-xs" aria-label="Destination">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="new" className="text-xs">Create new project</SelectItem>
                  <SelectItem value="existing" className="text-xs">Add to existing project</SelectItem>
                </SelectContent>
              </Select>
            </div>
            )}

            {needsProject && destinationMode === 'new' && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="import-project-name" className="text-xs text-muted-foreground">
                  Project name
                </Label>
                <Input
                  id="import-project-name"
                  className="h-8 text-xs"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                />
              </div>
            )}

            {needsProject && destinationMode === 'existing' && (
              <div className="flex flex-col gap-1.5">
                <Label className="text-xs text-muted-foreground">Project</Label>
                <Select
                  value={existingProjectId || '__none__'}
                  onValueChange={(v) => {
                    setExistingProjectId(v == null || v === '__none__' ? '' : v)
                    // Choices and unticked requests belong to the project they were made for.
                    setEnrichPicks({})
                    setEnrichSkipped(new Set())
                  }}
                >
                  <SelectTrigger className="h-8 text-xs" aria-label="Existing project">
                    <SelectValue placeholder="Select project…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__" className="text-xs text-muted-foreground">
                      Select project…
                    </SelectItem>
                    {editable.map((p) => (
                      <SelectItem key={p.id} value={p.id} className="text-xs font-mono">
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {enrichApplicable && (
              <div className="flex items-start gap-2">
                <Checkbox
                  aria-labelledby="import-enrich-label"
                  checked={enrichOn}
                  onCheckedChange={(v) => changeEnrich(v === true)}
                  className="mt-0.5"
                />
                <div className="flex flex-col gap-0.5">
                  <Label id="import-enrich-label" className="text-xs cursor-pointer" onClick={() => changeEnrich(!enrichOn)}>
                    Enrich synced endpoints
                  </Label>
                  <p className="text-[10px] text-muted-foreground leading-snug">
                    On: add the collection's examples, values and descriptions to the synced endpoints it matches; nothing is
                    created. Off: import the collection as new endpoints, like any other project.
                  </p>
                </div>
              </div>
            )}

            {integrationsPending && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {integrations.isError ? (
                  <>
                    Couldn't check whether this project is synced.
                    <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => void integrations.refetch()}>
                      Retry
                    </Button>
                  </>
                ) : (
                  <>
                    <Loader2 size={12} className="animate-spin" /> Checking whether this project is synced…
                  </>
                )}
              </p>
            )}
            {enriching && endpointQuery.isError && (
              <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                Couldn't load the project's endpoints to match against.
                <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => void endpointQuery.refetch()}>
                  Retry
                </Button>
              </p>
            )}
            {enriching && enrichMatches === null && !endpointQuery.isError && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 size={12} className="animate-spin" /> Matching requests to synced endpoints…
              </p>
            )}
            {enriching && enrichMatches !== null && (
              <EnrichSyncedPreview
                plan={plan}
                matches={enrichMatches}
                picks={enrichPicks}
                onPick={(planId, endpointId) => setEnrichPicks((prev) => ({ ...prev, [planId]: endpointId }))}
                skipped={enrichSkipped}
                onToggle={(planId, enrich) =>
                  setEnrichSkipped((prev) => {
                    const next = new Set(prev)
                    if (enrich) next.delete(planId)
                    else next.add(planId)
                    return next
                  })
                }
                pairs={enrichPairs}
              />
            )}

            {hasCollection && destinationMode === 'existing' && !enriching && (
              <div className="flex items-start gap-2">
                <Checkbox
                  aria-labelledby="import-skip-duplicates-label"
                  checked={skipDuplicateEndpoints}
                  onCheckedChange={(v) => setSkipDuplicateEndpoints(v === true)}
                  className="mt-0.5"
                />
                <div className="flex flex-col gap-0.5">
                  <Label
                    id="import-skip-duplicates-label"
                    className="text-xs cursor-pointer"
                    onClick={() => setSkipDuplicateEndpoints((v) => !v)}
                  >
                    Ignore duplicate endpoints
                  </Label>
                  <p className="text-[10px] text-muted-foreground leading-snug">
                    Skips any endpoint the project already has with the same name in the same
                    folder, and adds the rest to the project's matching folders. Project
                    variables it already has keep their current values.
                  </p>
                </div>
              </div>
            )}

            {hasCollection && !enriching && (
            <div className="flex items-start gap-2">
              <Checkbox
                aria-labelledby="import-create-resources-label"
                checked={createResources}
                onCheckedChange={(v) => setCreateResources(v === true)}
                className="mt-0.5"
              />
              <div className="flex flex-col gap-0.5">
                <Label
                  id="import-create-resources-label"
                  className="text-xs cursor-pointer"
                  onClick={() => setCreateResources((v) => !v)}
                >
                  Create resources from example responses
                </Label>
                <p className="text-[10px] text-muted-foreground leading-snug">
                  Off: only endpoints and examples are imported. On: also creates a Response
                  Resource per endpoint from its first successful example.
                </p>
              </div>
            </div>
            )}

            {nothingSelected && !enriching && (
              <p className="text-[10px] text-amber-700 dark:text-amber-400 leading-snug">
                Select at least one endpoint above to import.
              </p>
            )}

            {hasCollection && !enriching && (
              <p className="text-[10px] text-muted-foreground leading-snug">
                {destinationMode === 'existing' && skipDuplicateEndpoints
                  ? 'Import never overwrites existing endpoints — duplicates are left as they are.'
                  : 'Import never overwrites existing endpoints — everything is created new.'}
              </p>
            )}
            </div>
          </div>
        )}

        {/* Progress phase */}
        {phase === 'progress' && (
          <div className="flex flex-auto min-h-0 flex-col gap-3 overflow-y-auto">
            <div
              ref={progressRef}
              className="grow basis-48 min-h-48 overflow-y-auto rounded-md border border-border bg-muted/20 p-3 font-mono text-[11px] text-muted-foreground flex flex-col gap-0.5"
              role="log"
              aria-live="off"
              aria-label="Import progress"
            >
              {progressLines.map((line, i) => (
                <ImportProgressLine key={i} line={line} />
              ))}
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Loader2 size={10} className="animate-spin" />
                Working…
              </span>
            </div>
            <ProgressAnnouncement lines={progressLines} />
          </div>
        )}

        {/* Done phase */}
        {phase === 'done' && result && (
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto group-data-[maximized]/dialog:mx-auto group-data-[maximized]/dialog:w-full group-data-[maximized]/dialog:max-w-2xl">
            <div ref={doneRef} className="flex items-center gap-2 self-start text-green-700 dark:text-green-400">
              <CheckCircle2 size={16} />
              <span className="text-sm font-medium">Import complete</span>
            </div>
            <div className="rounded-md border border-border bg-muted/20 p-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
              {hasCollection && (
                <>
                  <StatRow label="Folders" value={result.folderCount} />
                  <StatRow label="Endpoints" value={result.endpointCount} />
                  <StatRow label="DTOs created" value={result.dtoCount} />
                  <StatRow label="Resources created" value={result.resourceCount} />
                  <StatRow label="Examples" value={result.exampleCount} />
                </>
              )}
              {needsProject && <StatRow label="Variables" value={result.variableCount} />}
              {result.environments.length > 0 && (
                <StatRow label="Environments" value={result.environments.length} />
              )}
              {plan?.globalVariables.length ? (
                <StatRow label="Global variables" value={result.globalVariableCount} />
              ) : null}
              {result.placeholderVariableCount > 0 && (
                <StatRow label="Variables to fill in" value={result.placeholderVariableCount} />
              )}
              {result.skippedEndpointCount > 0 && (
                <StatRow label="Duplicates skipped" value={result.skippedEndpointCount} />
              )}
            </div>
            {result.projectId !== null && (
              <p className="text-xs text-muted-foreground">
                The project has been selected in the sidebar.
              </p>
            )}
            {createdEnvironmentNames.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Created {createdEnvironmentNames.length === 1 ? 'environment' : 'environments'}{' '}
                {createdEnvironmentNames.join(', ')}.
              </p>
            )}
            {matchedEnvironmentNames.length > 0 && (
              <p className="text-xs text-muted-foreground">
                The project already had {matchedEnvironmentNames.join(', ')} — only variables with no
                value were filled in, nothing was overwritten.
              </p>
            )}
            {result.baseUrlFollows !== null && (
              <p className="text-xs text-muted-foreground">
                The Base URL is <span className="font-mono text-foreground">{result.baseUrlFollows}</span>, so Send uses
                the selected environment's own host.
              </p>
            )}
            {result.baseUrlKept !== null && (
              <p className="text-xs text-muted-foreground">
                {result.baseUrlKept
                  ? <>The project's Base URL stays <span className="font-mono text-foreground">{result.baseUrlKept}</span>, so every environment sends there — </>
                  : "Couldn't set the project's Base URL — "}
                set it to <span className="font-mono text-foreground">{plan?.baseUrl}</span> in Project Settings to
                use each environment's own host.
              </p>
            )}
            {result.secretOverrideCount > 0 && (
              <p className="text-xs text-muted-foreground">
                {result.secretOverrideCount === 1 ? '1 secret value was' : `${result.secretOverrideCount} secret values were`}{' '}
                saved as your personal {result.secretOverrideCount === 1 ? 'override' : 'overrides'} for their environment (the Variables panel's Global
                tab → Your overrides) — your teammates see the variable, not your value.
              </p>
            )}
            {result.secretOverrideFailedNames.length > 0 && (
              <p className="text-xs text-muted-foreground">
                These secret values couldn't be saved as your overrides — add them on the Variables
                panel's Global tab → Your overrides: {result.secretOverrideFailedNames.join(', ')}.
              </p>
            )}
            {selectedEnvironmentName !== null && (
              <p className="text-xs text-muted-foreground">
                Selected environment: <span className="font-medium text-foreground">{selectedEnvironmentName}</span>.
              </p>
            )}
            {result.globalVariableCount > 0 && (
              <p className="text-xs text-muted-foreground">
                The globals file was added to your Global variables (the Variables panel's Global
                tab) — only ones with no value were filled in.
              </p>
            )}
            {result.globalVariableFailedNames.length > 0 && (
              <p className="text-xs text-muted-foreground">
                These Global variables couldn't be saved — add them on the Variables panel's Global
                tab: {result.globalVariableFailedNames.join(', ')}.
              </p>
            )}
            {result.collectionVariableTarget === 'environments' && (
              <p className="text-xs text-muted-foreground">
                The collection's variables were added to every environment with their values —
                find them on the Variables panel's Project tab.
              </p>
            )}
            {result.collectionVariableTarget === 'project' && (
              <p className="text-xs text-muted-foreground">
                The project has no environment, so the collection's variables were saved on the
                project, where the Variables panel doesn't list them — add an environment on its
                Project tab and set them there.
              </p>
            )}
            {result.collectionVariableFailedNames.length > 0 && (
              <p className="text-xs text-muted-foreground">
                These collection variables couldn't be saved in every environment — check them on
                the Variables panel's Project tab: {result.collectionVariableFailedNames.join(', ')}.
              </p>
            )}
            {result.placeholderVariableTarget === 'environments' && (
              <p className="text-xs text-muted-foreground">
                Variables the requests use but nothing defined were added to every environment
                with no value — fill them in on the Variables panel's Project tab.
              </p>
            )}
            {result.placeholderVariableTarget === 'project' && (
              <p className="text-xs text-muted-foreground">
                The project has no environment, so variables the requests use but nothing defined
                were saved on the project with no value, where the Variables panel doesn't list
                them — add an environment on its Project tab and set them there.
              </p>
            )}
            {result.placeholderFailedNames.length > 0 && (
              <p className="text-xs text-muted-foreground">
                These variables the requests use couldn't be added — add them on the Variables
                panel's Project tab: {result.placeholderFailedNames.join(', ')}.
              </p>
            )}
            {result.placeholderUncheckedNames.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Couldn't check which variables already exist, so none were added for the requests'
                placeholders — check these on the Variables panel's Project tab:{' '}
                {result.placeholderUncheckedNames.join(', ')}.
              </p>
            )}
            {hasCollection && (
              <ImportChangesReport heading="What changed" collectionName={plan?.collectionName ?? ''} changes={result.changes} folders={plan?.folders ?? []} />
            )}
            {hasCollection && destinationMode === 'new' && plan?.baseUrl == null && (
              <div className="flex items-start gap-2 rounded-sm border border-amber-500/40 bg-amber-500/10 px-3 py-2">
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-800 dark:text-amber-400" />
                <p className="text-xs text-amber-800 dark:text-amber-400">
                  No Base URL was detected in this collection — set one in Project Settings
                  before sending, or requests will need a full URL each time.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Done phase, enrich */}
        {phase === 'done' && enrichResult && (
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto group-data-[maximized]/dialog:mx-auto group-data-[maximized]/dialog:w-full group-data-[maximized]/dialog:max-w-2xl">
            <div ref={doneRef} className="flex items-center gap-2 self-start text-green-700 dark:text-green-400">
              <CheckCircle2 size={16} />
              <span className="text-sm font-medium">Import complete</span>
            </div>
            <div className="rounded-md border border-border bg-muted/20 p-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
              <StatRow label="Endpoints enriched" value={enrichResult.enrichedCount} />
              <StatRow label="Examples added" value={enrichResult.exampleCreatedCount} />
              <StatRow label="Examples updated" value={enrichResult.exampleUpdatedCount} />
            </div>
            {enrichResult.maskedExampleCount > 0 && (
              <p className="text-xs text-muted-foreground">
                {enrichResult.maskedExampleCount === 1 ? '1 example had' : `${enrichResult.maskedExampleCount} examples had`} a
                credential (a token, password, cookie or key) masked as <span className="font-mono">[redacted]</span>, because
                every project member can read examples.
              </p>
            )}
            {enrichResult.credentialCount > 0 && (
              <p className="text-xs text-muted-foreground">
                {enrichResult.credentialCount === 1 ? '1 credential value (a header, query param or body field) was' : `${enrichResult.credentialCount} credential values (headers, query params and body fields) were`} left
                out; the endpoint keeps its own auth and values.
              </p>
            )}
            {enrichResult.collectionVariableCount > 0 && (
              <p className="text-xs text-muted-foreground">
                {enrichResult.collectionVariableCount === 1 ? '1 collection variable was' : `${enrichResult.collectionVariableCount} collection variables were`} added
                to the project's environments (names it already had are unchanged).
              </p>
            )}
            {enrichResult.collectionVariableFailedNames.length > 0 && (
              <p className="text-xs text-muted-foreground">
                These collection variables couldn't be saved: {enrichResult.collectionVariableFailedNames.join(', ')}.
              </p>
            )}
            {enrichResult.keptBodyNames.length > 0 && (
              <p className="text-xs text-muted-foreground">
                The saved body stayed as it was, because it couldn't be merged without changing what it sends:{' '}
                {enrichResult.keptBodyNames.join(', ')}.
              </p>
            )}
            {enrichResult.failed.length > 0 && (
              <div className="flex items-start gap-2 rounded-sm border border-amber-500/40 bg-amber-500/10 px-3 py-2">
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-800 dark:text-amber-400" />
                <p className="text-xs text-amber-800 dark:text-amber-400">
                  These requests couldn't be saved: {enrichResult.failed.map((f) => `${f.name} (${f.message})`).join('; ')}.
                </p>
              </div>
            )}
            {enrichSummary && (
              <>
                <LeftOutList heading="Left out" items={enrichSummary.leftOut} showReason />
                <EnrichLeftOutStep plan={plan!} leftOut={enrichSummary.leftOut} projectId={existingProjectId} />
                <NotBroughtOverLine groups={enrichSummary.notBrought} />
              </>
            )}
            <p className="text-xs text-muted-foreground">The project has been selected in the sidebar.</p>
          </div>
        )}

        {/* Error phase */}
        {phase === 'error' && (
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto group-data-[maximized]/dialog:mx-auto group-data-[maximized]/dialog:w-full group-data-[maximized]/dialog:max-w-2xl">
            <ErrorBox title="Import failed" message={importError} />
            <p className="text-[10px] text-muted-foreground leading-snug">
              Resources created before the failure are left in place. You can delete or edit them manually.
            </p>
          </div>
        )}

        <DialogFooter>
          {phase === 'preview' && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={handleClose}
              >
                Cancel
              </Button>
              {parseError && onChooseAnother && (
                <Button type="button" size="sm" className="h-7 text-xs" onClick={onChooseAnother}>
                  Choose another file
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                className="h-7 text-xs"
                disabled={
                  !plan ||
                  integrationsPending ||
                  (enriching && enrichPairs.length === 0) ||
                  (!enriching && nothingSelected) ||
                  (needsProject && destinationMode === 'new' && !projectName.trim()) ||
                  (needsProject && destinationMode === 'existing' && !existingProjectId)
                }
                onClick={() => void handleImport()}
              >
                {importLabel}
              </Button>
            </>
          )}

          {phase === 'error' && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={handleClose}
              >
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
            <>
              <Button
                type="button"
                variant={result?.firstEndpointId ? 'ghost' : 'default'}
                size="sm"
                className="h-7 text-xs"
                onClick={handleClose}
              >
                Close
              </Button>
              {result?.firstEndpointId && (
                <Button
                  type="button"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={handleOpenFirstEndpoint}
                >
                  Open first endpoint
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// `depth` is 0-indexed (a root folder is depth 0) — the displayed count is levels, so +1.
function maxFolderDepth(plan: ImportPlan): number {
  return plan.folders.reduce((max, f) => Math.max(max, f.depth), 0) + 1
}

function secretCount(variables: ImportPlan['environments'][number]['variables']): number {
  return variables.filter((v) => v.secret).length
}

function pluralize(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

function CountChip({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col items-center gap-0.5 rounded border border-border bg-background p-2">
      <span className="font-mono text-sm font-semibold text-foreground">{value}</span>
      <span className="text-[10px] text-muted-foreground">{label}</span>
    </div>
  )
}

function StatRow({ label, value }: { label: string; value: number }) {
  return (
    <>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-xs font-mono text-foreground">{value}</span>
    </>
  )
}
