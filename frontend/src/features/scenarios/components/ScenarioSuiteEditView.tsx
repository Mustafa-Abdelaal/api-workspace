import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { REDACTED_HEADER_VALUE } from '@/lib/headerDedupe'
import { extractRowsOnPick } from '@/lib/chainRules'
import { revealStep } from '@/lib/revealStep'
import { playEffect } from '@/lib/sakuga'
import { restoreMaskedBodyFields } from '@/lib/scenarioRunRedaction'
import { endpointHeaderNamed, savedBodyFields } from '@/lib/exampleDraftSeed'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  rectIntersection,
  useSensor,
  useSensors,
  type Announcements,
  type Collision,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError } from '@/lib/api'
import { pickPathParams } from '@/lib/urlTokens'
import { ScenarioStepCard } from '@/features/scenarios/components/ScenarioStepCard'
import { duplicateStepAfter } from '@/lib/duplicateStepAfter'
import { binaryRowOf } from '@/lib/multipartBody'
import { adoptSavedSteps, draftStepMissingFile } from '@/lib/stepFileRows'
import { endpointStepLabel } from '@/lib/endpointStepLabel'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { savedWaitSeconds } from '@/lib/waitTime'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { canEditProject } from '@/lib/permissions'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import { listExamples } from '@/features/examples/api'
import { exampleListQueryKey } from '@/features/examples/queries/useExampleMutations'
import { getDTOForEndpoint } from '@/features/dtos/api'
import { dtoQueryKey } from '@/features/dtos/queries/useDTOQuery'
import { listFieldsForDTO } from '@/features/fields/api'
import { fieldListForDTOQueryKey } from '@/features/fields/queries/useFieldList'
import { authInjectionKeys } from '@/lib/authInjector'
import { dispatch } from '@/lib/requestDispatcher'
import { buildEnvironmentScope, buildVariableMap, usesProjectDefault } from '@/lib/interpolation'
import { buildExecutionRequest } from '@/lib/buildExecutionRequest'
import { useUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { useGoverningEnvironment } from '@/hooks/useGoverningEnvironment'
import { useProductionRunGuard } from '@/hooks/useProductionRunGuard'
import { useInheritedAuthResolver } from '@/hooks/useInheritedAuth'
import { useAuthAreas } from '@/features/projects/queries/useAuthAreas'
import { usePersonalVariableScopes } from '@/hooks/usePersonalVariableScopes'
import { useSecretKeyTest } from '@/hooks/useSecretKeyTest'
import { useEnvironmentBaseUrls, useWorkflowUrlContext } from '@/hooks/useWorkflowBaseUrls'
import { useStableCallback, useStableContent, useStableContentByKey } from '@/hooks/useStableContent'
import type { ProjectDefaultHeader } from '@/types/project'
import { useEnvironmentVariableList, useUpsertEnvironmentVariable } from '@/features/variables/queries/useEnvironments'
import { useUpsertGlobalVariable } from '@/features/variables/queries/usePersonalVariables'
import { useProjectVariableList, useUpsertProjectVariable } from '@/features/variables/queries/useProjectVariables'
import { extractVariables, splitExtractedByScope } from '@/lib/scenarioVariables'
import { scenarioSessionEpoch, useScenarioRunStore } from '@/stores/scenarioRunStore'
import type { ExtractTarget } from '@/features/scenarios/components/ExtractVariableNameInput'
import { BUILTIN_SUGGESTIONS, type VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { BODY_METHODS } from '@/lib/constants'
import { defaultBodyMode } from '@/lib/serializeBody'
import {
  useCreateScenarioSuite,
  useDismissDetachedStep,
  useUpdateScenarioSuite,
} from '@/features/scenarios/queries/useScenarioSuiteMutations'
import { playUndo } from '@/lib/sakuga/playUndo'
import {
  type StepDraft,
  type FormState,
  type StepFieldTouched,
  type DryRunResult,
  extractRowsToRules,
  parseJsonField,
  recordToHeaderRows,
  headerRowsToRecord,
  bodyTextToRows,
  bodyRowsToText,
  newStepDraft,
  defaultForm,
  applyScenarioSuiteTemplate,
  reorderSteps,
  buildSuitePayload,
  hasUnsavedSuiteChanges,
  isUntouchedNewSuite,
  splitStepUrl,
  stepRequestBody,
  isFileBodyMode,
  endpointFileBodyPatch,
  stepRequestUrl,
  stepVariableSuggestions,
  workflowVariableNames,
} from '@/lib/stepDraft'
import type { Endpoint } from '@/types/endpoint'
import type { ScenarioSuite } from '@/types/scenario'

const NO_WORKFLOW_VALUES: Record<string, string> = {}
const NO_DEFAULT_HEADERS: ProjectDefaultHeader[] = []

/** The step card drawn for `key`: what the drag effects aim at. */
function stepCard(key: string | number | undefined): Element | null {
  return Array.from(document.querySelectorAll('[data-step-key]')).find((el) => el.getAttribute('data-step-key') === String(key)) ?? null
}

interface ScenarioSuiteEditViewProps {
  tabId: string
  projectId: string
  /** Undefined = create mode (an unsaved Workflow — `tabId` is a client-only temp uuid);
   *  provided = edit mode (`tabId` is the suite's own real id). */
  suite?: ScenarioSuite
  /** Called once the create/update mutation succeeds. Create: the caller swaps this tab's
   *  temp id for the real created suite's id. Update: the caller decides what to show next
   *  (e.g. switch the tab to Run view). */
  onSaved: (suite: ScenarioSuite) => void
}

/** Collision detection for a keyboard move of a step. `sortableKeyboardCoordinates` lines the moved
 * card's bottom edge up with the step it passes going down, and its top edge going up, so a tall
 * card passing a short (e.g. collapsed) one still overlaps its own slot most and `rectIntersection`
 * would keep it in place. The step below whose bottom edge, or above whose top edge, is nearest the
 * card's matching edge is the one it is over; unmoved, it is over its own slot. */
const keyboardStepCollision: CollisionDetection = ({ active, collisionRect, droppableRects, droppableContainers }) => {
  const origin = droppableRects.get(active.id)
  if (!origin || collisionRect.top === origin.top) return [{ id: active.id }]
  const movedDown = collisionRect.top > origin.top
  let best: Collision | null = null
  let bestDistance = Infinity
  for (const container of droppableContainers) {
    if (container.id === active.id) continue
    const rect = droppableRects.get(container.id)
    if (!rect || (movedDown ? rect.top <= origin.top : rect.top >= origin.top)) continue
    const distance = movedDown ? Math.abs(rect.bottom - collisionRect.bottom) : Math.abs(rect.top - collisionRect.top)
    if (distance < bestDistance) {
      bestDistance = distance
      best = { id: container.id, data: { droppableContainer: container, value: distance } }
    }
  }
  return best ? [best] : [{ id: active.id }]
}

export function ScenarioSuiteEditView({
  tabId,
  projectId,
  suite,
  onSaved,
}: ScenarioSuiteEditViewProps) {
  const currentUserName = useAuthStore((s) => s.user?.name ?? null)
  const isEditMode = !!suite
  const seedScenarioDraft = useUIStore((s) => s.seedScenarioDraft)
  const updateScenarioDraft = useUIStore((s) => s.updateScenarioDraft)
  // One-shot create-mode seed set by whoever opened this tab ("Add to Workflow" from an
  // Endpoint's Contract tab, or a starter template from the sidebar's New Workflow menu) —
  // see store.ts's `pendingScenarioSeed`. Read once via a lazy initializer (not a live
  // selector) since it must be consumed exactly once and then cleared.
  const [{ initialEndpoints, initialName, initialTemplate }] = useState(
    () => useUIStore.getState().pendingScenarioSeed[tabId] ?? {},
  )
  const clearPendingScenarioSeed = useUIStore((s) => s.clearPendingScenarioSeed)
  const draft = useUIStore((s) => s.scenarioDrafts[tabId])

  const [stepParseError, setStepParseError] = useState<string | null>(null)

  // Whether this tab already had a draft *before this mount* — computed once, from the
  // store's actual state, so it stays correct across remounts (switching tabs away and
  // back unmounts/remounts this view — see WorkspacePage's per-tab TabErrorBoundary).
  // A local `useRef`/`useState(false)` guard would incorrectly re-fire on every remount;
  // this reads real persisted state instead.
  const [draftAlreadyExisted] = useState(() => !!useUIStore.getState().scenarioDrafts[tabId])

  const createSuite = useCreateScenarioSuite(projectId)
  const updateSuite = useUpdateScenarioSuite(projectId)
  const dismissDetached = useDismissDetachedStep(projectId)
  const queryClient = useQueryClient()
  const { data: projects } = useProjectList()
  const project = projects?.find((p) => p.id === projectId)
  // A shared empty list while loading: a fresh `[]` each render would re-render every step card.
  const { data: projectDefaultHeaders = NO_DEFAULT_HEADERS } = useProjectDefaultHeaders(projectId)

  // Resolved against this suite's own fixed `projectId`, not the raw global
  // `activeEnvironmentId` — the same fix already applied to the real run in
  // useRunScenarioSuite.ts (F-V3); the dry-run preview was the one path still on the
  // raw store value, so it could resolve variables against whatever project happened
  // to be focused in the sidebar rather than the suite's own project.
  const { environmentId: activeEnvironmentId } = useGoverningEnvironment(projectId)
  const { globalRows: globalVariables, overrideRows, globalScope, overrideScope } = usePersonalVariableScopes(projectId)
  const upsertGlobalVariable = useUpsertGlobalVariable()
  const { data: envVarRows = [] } = useEnvironmentVariableList(activeEnvironmentId)
  const { data: projectVarRows = [] } = useProjectVariableList(projectId)
  const isSecretKey = useSecretKeyTest(projectId)
  const upsertEnvVariable = useUpsertEnvironmentVariable(activeEnvironmentId, projectId)
  const upsertProjectVariable = useUpsertProjectVariable(projectId)
  // Workflow-local values (WF-06) this workflow extracted this session, from a Run or a Send here.
  const workflowValues = useScenarioRunStore((s) => s.workflowVariables[tabId]) ?? NO_WORKFLOW_VALUES
  const mergeWorkflowVariables = useScenarioRunStore((s) => s.mergeWorkflowVariables)

  // UX-workflow-reorder-keyboard — as in FolderTreePanel: the KeyboardSensor makes the handle's
  // "press space to pick up" description true (Space, arrows, Space to drop, Escape to cancel),
  // and it is what lets the step-named `announcements` below reach a screen reader.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  // A keyboard move needs its own collision detection (see `keyboardStepCollision`); a mouse drag
  // keeps dnd-kit's default.
  const keyboardDragRef = useRef(false)
  const collisionDetection = useCallback<CollisionDetection>(
    (args) => (keyboardDragRef.current ? keyboardStepCollision(args) : rectIntersection(args)),
    [],
  )
  function handleDragStart(event: DragStartEvent) {
    keyboardDragRef.current = event.activatorEvent instanceof KeyboardEvent
    void playEffect(stepCard(event.active.id), 'row-pickup')
  }
  // A real move, waiting for the reordered list to render so the effects aim at the new slots.
  const movedStepRef = useRef<{ key: string; fromIndex: number } | null>(null)

  // Built from this suite's own project/environment fetches above, not `useAllVariableSuggestions()` —
  // that hook reads `useUIStore.selectedProjectId` (the open tab's project), which can differ from this
  // suite's fixed `projectId` (the same mismatch Finding 8's persistence fix deliberately avoided).
  const headerSuggestions = useMemo<VariableSuggestion[]>(() => {
    const seen = new Set<string>(BUILTIN_SUGGESTIONS.map((s) => s.key))
    const suggestions: VariableSuggestion[] = []
    for (const v of overrideRows) {
      const key = v.key.trim()
      if (!key || !v.value || seen.has(key)) continue
      seen.add(key)
      suggestions.push({ key, value: v.value, scope: 'override' })
    }
    const projectKeys = new Set(projectVarRows.map((v) => v.key.trim()))
    for (const v of envVarRows) {
      const key = v.key.trim()
      if (!key || seen.has(key) || usesProjectDefault(key, v.value, projectKeys)) continue
      seen.add(key)
      suggestions.push({ key, value: v.value ?? '', scope: 'env' })
    }
    for (const v of projectVarRows) {
      const key = v.key.trim()
      if (!key || seen.has(key)) continue
      seen.add(key)
      suggestions.push({ key, value: v.value ?? '', scope: 'project' })
    }
    for (const v of globalVariables) {
      const key = v.key.trim()
      if (!key || seen.has(key)) continue
      seen.add(key)
      suggestions.push({ key, value: v.value ?? '', scope: 'global' })
    }
    return [...suggestions, ...BUILTIN_SUGGESTIONS]
  }, [overrideRows, envVarRows, projectVarRows, globalVariables])

  const form = draft?.form

  // dnd-kit's default announcements name a step by its key; these say its number and label, and
  // where it lands ("Step 2, Log in, moved to position 3"). Steps reorder only on drop, so the
  // indices here are the ones the user sees during the drag. dnd-kit reports the step as over its
  // own slot right after pick-up; that first report stays silent so "Picked up …" isn't replaced.
  const formSteps = form?.steps
  useEffect(() => {
    const moved = movedStepRef.current
    if (!moved || !formSteps) return
    movedStepRef.current = null
    const landing = stepCard(moved.key)
    void playEffect(landing, 'row-drop')
    // The step now in the old slot marks where the moved one came from.
    void playEffect(landing, 'step-reorder', { from: stepCard(formSteps[moved.fromIndex]?.key) })
  }, [formSteps])
  // Removing a step takes the focused Remove button with it. Focus goes to the step that took its
  // place (its collapse control), else the one above, else the Add step button — never <body>.
  // Undo uses the same ref to focus the step it restores.
  // `undefined` = nothing pending; `null` = no step left.
  const focusAfterRemoveRef = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    const pending = focusAfterRemoveRef.current
    if (pending === undefined) return
    focusAfterRemoveRef.current = undefined
    const selector = pending === null ? '[data-add-step]' : '[data-step-toggle]'
    const target = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
      (el) => pending === null || el.dataset.stepToggle === pending,
    )
    target?.focus()
  }, [formSteps])
  const reorderMovedRef = useRef(false)
  const announcements = useMemo<Announcements>(() => {
    const list = formSteps ?? []
    const position = (key: string | number) => list.findIndex((s) => s.key === key) + 1
    const describe = (key: string | number) => {
      const step = list.find((s) => s.key === key)
      return `Step ${position(key)}, ${step?.label.trim() || 'untitled step'}`
    }
    return {
      onDragStart: ({ active }) => {
        reorderMovedRef.current = false
        return `Picked up ${describe(active.id)}.`
      },
      onDragOver: ({ active, over }) => {
        if (!reorderMovedRef.current && over?.id === active.id) return undefined
        reorderMovedRef.current = true
        return over ? `${describe(active.id)} is over position ${position(over.id)}.` : `${describe(active.id)} is not over a step.`
      },
      onDragEnd: ({ active, over }) =>
        over && over.id !== active.id
          ? `${describe(active.id)} moved to position ${position(over.id)}.`
          : `${describe(active.id)} was dropped in its place.`,
      onDragCancel: ({ active }) => `Moving ${describe(active.id)} was cancelled.`,
    }
  }, [formSteps])

  // What an extract rule's variable name can pick (WF-06): the names this workflow already
  // extracts, then each existing Environment/Project/Global variable under its own scope.
  const extractTargets = useMemo<ExtractTarget[]>(() => {
    const targets: ExtractTarget[] = workflowVariableNames(form?.steps ?? []).map((key) => ({
      key,
      value: workflowValues[key] ?? '',
      scope: 'workflow',
    }))
    const rowsByScope: Array<[ExtractTarget['scope'], Array<{ key: string; value: string | null }>]> = [
      ['env', envVarRows],
      ['project', projectVarRows],
      ['global', globalVariables],
    ]
    for (const [scope, rows] of rowsByScope) {
      const seen = new Set<string>()
      for (const v of rows) {
        const key = v.key.trim()
        if (!key || seen.has(key)) continue
        seen.add(key)
        targets.push({ key, value: v.value ?? '', scope, secret: isSecretKey(key) })
      }
    }
    return targets
  }, [form?.steps, workflowValues, envVarRows, projectVarRows, globalVariables, isSecretKey])

  // What a step's path resolves to under the viewer's environment (shown on each card), and
  // every environment's Base URL, which a step picked before steps stored their path may still
  // carry in its URL (UX-workflow-step-host-frozen).
  const urlContext = useWorkflowUrlContext(projectId)
  const hasHostInEndpointStep = (draft?.form.steps ?? []).some(
    (step) => step.mode === 'endpoint' && step.endpointId !== null && /^https?:\/\//i.test(step.url),
  )
  const environmentBases = useEnvironmentBaseUrls(projectId, hasHostInEndpointStep)

  // One-time initial form, computed synchronously on first mount only — folds in edit-mode
  // seeding (defaultForm(suite)) and create-mode template seeding (both synchronous). The
  // `initialEndpoint` case (async — needs an example/DTO fetch) is applied separately below,
  // once, via `handleEndpointSelect`.
  const [initialForm] = useState<FormState>(() => {
    if (isEditMode) return defaultForm(suite)
    if (initialTemplate) {
      return applyScenarioSuiteTemplate(defaultForm(undefined), initialTemplate)
    }
    if (initialEndpoints?.length) {
      return { ...defaultForm(undefined), name: initialName ?? '', steps: initialEndpoints.map(() => newStepDraft()) }
    }
    return defaultForm(undefined)
  })

  const mutation = isEditMode ? updateSuite : createSuite

  const errorMessage = mutation.isError
    ? mutation.error instanceof ApiError
      ? (mutation.error.payload.errors?.name?.[0] ?? mutation.error.payload.message)
      : 'An unexpected error occurred'
    : null

  function setForm(updater: FormState | ((s: FormState) => FormState)) {
    updateScenarioDraft(tabId, (d) => ({
      ...d,
      form: typeof updater === 'function' ? (updater as (s: FormState) => FormState)(d.form) : updater,
    }))
  }

  function setDryRunResults(updater: (r: Record<string, DryRunResult>) => Record<string, DryRunResult>) {
    updateScenarioDraft(tabId, (d) => ({ ...d, dryRunResults: updater(d.dryRunResults) }))
  }

  function setFieldTouched(updater: (t: Record<string, StepFieldTouched>) => Record<string, StepFieldTouched>) {
    updateScenarioDraft(tabId, (d) => ({ ...d, fieldTouched: updater(d.fieldTouched) }))
  }

  function setCollapsedKeys(updater: (keys: string[]) => string[]) {
    updateScenarioDraft(tabId, (d) => ({ ...d, collapsedKeys: updater(d.collapsedKeys) }))
  }

  function setNoExampleHint(updater: (h: Record<string, boolean>) => Record<string, boolean>) {
    updateScenarioDraft(tabId, (d) => ({ ...d, noExampleHint: updater(d.noExampleHint) }))
  }

  // Feeds the tab's unsaved dot, the close prompt and the reload warning, like an endpoint
  // tab. Compared on the payload a save would send, so only real edits count.
  const setSaveStatus = useUIStore((s) => s.setSaveStatus)
  // A new workflow seeded from a starter template and not touched since is not an unsaved edit.
  const draftTemplate = draft?.template
  const hasUnsavedChanges = useMemo(() => {
    if (!form) return null
    if (!suite && draftTemplate) return !isUntouchedNewSuite(form, draftTemplate)
    return hasUnsavedSuiteChanges(form, suite)
  }, [form, suite, draftTemplate])
  useEffect(() => {
    if (hasUnsavedChanges !== null) setSaveStatus(tabId, hasUnsavedChanges ? 'unsaved' : 'saved')
  }, [tabId, hasUnsavedChanges, setSaveStatus])
  const dryRunResults = draft?.dryRunResults ?? {}
  const fieldTouched = draft?.fieldTouched ?? {}
  const collapsedKeys = draft?.collapsedKeys ?? []
  const noExampleHint = draft?.noExampleHint ?? {}

  // A Raw pick stays on its own step: every new step starts in Form (CLAUDE.md Rule 14).
  function updateStep(key: string, patch: Partial<StepDraft>) {
    setForm((s) => ({ ...s, steps: s.steps.map((step) => (step.key === key ? { ...step, ...patch } : step)) }))
  }

  function addStep() {
    const step = newStepDraft()
    setForm((s) => ({ ...s, steps: [...s.steps, step] }))
    revealStep(step.key)
  }

  function removeStep(key: string) {
    const step = form?.steps.find((candidate) => candidate.key === key)
    const index = form?.steps.findIndex((candidate) => candidate.key === key)
    focusAfterRemoveRef.current = form && index !== undefined ? ((form.steps[index + 1] ?? form.steps[index - 1])?.key ?? null) : null
    setForm((s) => ({ ...s, steps: s.steps.filter((candidate) => candidate.key !== key) }))
    // No step under that key — nothing removed, nothing to undo.
    if (step === undefined || index === -1) return
    toast.success(`Removed step ${index + 1}`, {
      action: {
        label: 'Undo',
        onClick: (event) => {
          playUndo(event)
          // Sonner restores focus to the element that was focused before the toasts were entered
          // when focus leaves the toast list (a synchronous blur handler). Blur the toast button
          // first so that restore happens before the formSteps effect below moves focus to the
          // restored step — otherwise a keyboard user lands on the step that was focused before,
          // not the one that came back. Don't remove this without the effect: it is what makes
          // Undo win against Sonner's focus restore.
          event.currentTarget.blur()
          focusAfterRemoveRef.current = step.key
          setForm((s) => ({
            ...s,
            steps: [...s.steps.slice(0, index), step, ...s.steps.slice(index)],
          }))
        },
      },
    })
  }

  function handleDuplicateStep(key: string) {
    setForm((s) => ({ ...s, steps: duplicateStepAfter(s.steps, key) }))
  }

  /** Records the dismissal on the saved step right away (ADR 037 §6.4): it isn't a draft edit, so it
   *  needs no Save, and the step keeps a one-line marker naming who dismissed it. */
  function handleDismissDetached(key: string) {
    if (!suite) return
    dismissDetached.mutate({ suiteId: suite.id, stepId: key }, {
      onSuccess: (saved) => {
        const step = saved.steps.find((s) => s.id === key)
        if (step) updateStep(key, { detachedDismissedBy: step.detached_dismissed_by_name, detachedDismissedAt: step.detached_dismissed_at })
      },
    })
  }

  function toggleStepMode(key: string) {
    setForm((s) => ({
      ...s,
      steps: s.steps.map((step) =>
        step.key === key
          ? { ...step, mode: step.mode === 'endpoint' ? 'custom' : 'endpoint', endpointId: null, endpointPrivateTo: null }
          : step,
      ),
    }))
  }

  function touchField(key: string, field: keyof StepFieldTouched) {
    setFieldTouched((t) => {
      const current: StepFieldTouched = t[key] ?? { assertions: false, body: false }
      return { ...t, [key]: { ...current, [field]: true } }
    })
  }

  function toggleCollapsed(key: string) {
    setCollapsedKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over) return
    const fromIndex = form?.steps.findIndex((s) => s.key === active.id) ?? -1
    if (over.id !== active.id && fromIndex >= 0) movedStepRef.current = { key: String(active.id), fromIndex }
    setForm((s) => ({ ...s, steps: reorderSteps(s.steps, active.id as string, over.id as string) }))
  }

  async function handleEndpointSelect(key: string, endpoint: Endpoint) {
    // The step stores the endpoint's path, never the host of the environment active now: a run
    // or Send resolves the Base URL from its own environment, like an endpoint's Send, so one
    // workflow runs on dev, staging and prod (UX-workflow-step-host-frozen). An endpoint with an
    // absolute URL keeps it as-is.
    const url = endpoint.path
    // The endpoint's own query params (enabled ones) become the step's Query Params rows — an
    // endpoint-mode step has no URL field to type them into, so a GET search endpoint would
    // otherwise send without its inputs (WF-01). An Example's own query params replace them below.
    const endpointQueryRows = (endpoint.query_params ?? [])
      .filter((p) => p.enabled && p.key.trim())
      .map((p) => ({ id: crypto.randomUUID(), key: p.key, value: p.value ?? '' }))
    const splitUrl = splitStepUrl(url)
    // The step's current endpoint: its saved rules are what the Extract rows hold while the user
    // hasn't edited them, so changing the endpoint can replace those rows instead of keeping the
    // old endpoint's (a kept login-token rule would make the run skip its own login).
    const step = form?.steps.find((s) => s.key === key)
    const previousEndpoint = step?.endpointId
      ? (queryClient.getQueryData<Endpoint[]>(endpointListQueryKey(projectId)) ?? []).find((e) => e.id === step.endpointId)
      : undefined
    updateStep(key, {
      endpointId: endpoint.id,
      // Your own local-only endpoint is labelled at once, as the saved step will be (ADR 037 §6.3).
      endpointPrivateTo: endpoint.is_local ? (currentUserName ?? 'you') : null,
      // Bound again: the step is no longer detached (ADR 037 §6.4); the save clears it on the server.
      detachedFrom: null,
      detachedDismissedBy: null,
      detachedDismissedAt: null,
      method: endpoint.method,
      url: splitUrl.url,
      queryRows: [...splitUrl.queryRows, ...endpointQueryRows],
      pathParams: pickPathParams(endpoint.path, endpoint.path_params) ?? {},
      label:
        form?.steps.find((s) => s.key === key)?.label.trim() ||
        endpointStepLabel(endpoint, queryClient.getQueryData<Endpoint[]>(endpointListQueryKey(projectId)) ?? []),
      // Finding 11 — snapshot the endpoint's own auth at selection time, same as method/url/headers/body.
      authType: endpoint.auth_type,
      authConfig: endpoint.auth_config,
      // The endpoint's saved post-request extract rules fill a step that has none yet, and replace
      // an untouched prefill from the previous endpoint; rows the user typed or edited always win
      // (UX-workflow-blank-copy).
      extract: extractRowsOnPick(step?.extract, endpoint.chain_rules, previousEndpoint?.chain_rules),
    })

    let defaultExample: Awaited<ReturnType<typeof listExamples>>[number] | undefined
    try {
      const examples = await queryClient.fetchQuery({
        queryKey: exampleListQueryKey(endpoint.id),
        queryFn: () => listExamples(endpoint.id),
      })
      defaultExample = [...examples].sort((a, b) => a.order - b.order)[0]
      if (defaultExample) {
        // A credential masked when the example was saved takes the endpoint's own value back (HIST-MASK-REQ).
        const exampleBody = defaultExample.request_body
          ? restoreMaskedBodyFields(defaultExample.request_body, savedBodyFields(endpoint.body, endpoint.body_mode))
          : null
        const bodyText = exampleBody ? JSON.stringify(exampleBody, null, 2) : ''
        // A masked header (`[redacted]`: Authorization, Cookie, a credential-named header) takes the
        // endpoint's own row of that name back; with none it is left out, since the placeholder would
        // be sent as the value (Run does not check for it) and an auth header is already supplied by
        // the step's inherited auth (authType/authConfig above).
        const exampleHeaders: Record<string, string> = {}
        for (const [name, value] of Object.entries(defaultExample.request_headers ?? {})) {
          if (value !== REDACTED_HEADER_VALUE) exampleHeaders[name] = value
          else {
            const own = endpointHeaderNamed(endpoint.headers, name)
            if (own) exampleHeaders[own.key] = own.value
          }
        }
        const exampleQuery = Object.entries(defaultExample.request_query_params ?? {}).filter(
          ([, value]) => value !== REDACTED_HEADER_VALUE,
        )
        updateStep(key, {
          headers: recordToHeaderRows(exampleHeaders),
          ...(exampleQuery.length > 0
            ? { queryRows: exampleQuery.map(([k, value]) => ({ id: crypto.randomUUID(), key: k, value })) }
            : {}),
          ...(defaultExample.request_body
            ? { bodyMode: defaultBodyMode(bodyText), bodyRows: bodyTextToRows(bodyText), bodyText }
            : {}),
        })
      }
    } catch {
      // Best-effort prefill — the picked endpoint/url/method above are already applied either way.
    }

    // WF-01 — no saved Example to prefill from: the endpoint's own saved request (what its Send
    // uses — enabled headers, and a JSON body) comes next, before the Request DTO below. A
    // urlencoded body isn't JSON, so a step (which sends JSON) can't take it.
    let usedEndpointRequest = false
    let usedEndpointBody = false
    if (!defaultExample) {
      const endpointHeaders = (endpoint.headers ?? []).filter(
        (h) => h.enabled && h.key.trim() && h.value !== REDACTED_HEADER_VALUE,
      )
      if (endpointHeaders.length > 0) {
        updateStep(key, { headers: endpointHeaders.map((h) => ({ id: crypto.randomUUID(), key: h.key, value: h.value })) })
        usedEndpointRequest = true
      }
    }
    // A Form-data or Binary endpoint's own rows win over an Example's body, which is a JSON object
    // that can't hold a File row.
    const fileBody = endpointFileBodyPatch(endpoint)
    if (fileBody) {
      updateStep(key, fileBody)
      if (stepRequestBody(fileBody)) usedEndpointRequest = true
    } else if (!defaultExample?.request_body) {
      // The body falls back separately: an Example saved without a request body still leaves the
      // endpoint's own saved body as the next source.
      const savedBody = endpoint.body_mode !== 'urlencoded' && endpoint.body ? parseJsonField(endpoint.body, 'Body') : null
      if (savedBody) {
        const bodyText = JSON.stringify(savedBody, null, 2)
        updateStep(key, { bodyMode: defaultBodyMode(bodyText), bodyRows: bodyTextToRows(bodyText), bodyText })
        usedEndpointRequest = true
        usedEndpointBody = true
      }
    }

    // P0-7 — no saved Example or saved body (or one with no request body) to prefill from: fall
    // back to the endpoint's linked Request DTO fields, mirroring BodyEditor.tsx's DTO-seed fallback
    // (store.ts:819-827) so a DTO-backed endpoint's step never renders a permanently-empty Body form.
    if (!fileBody && !defaultExample?.request_body && !usedEndpointBody) {
      try {
        const dto = await queryClient.fetchQuery({
          queryKey: dtoQueryKey(endpoint.id),
          queryFn: () => getDTOForEndpoint(endpoint.id),
        })
        if (dto) {
          const dtoFields = await queryClient.fetchQuery({
            queryKey: fieldListForDTOQueryKey(dto.id),
            queryFn: () => listFieldsForDTO(dto.id),
          })
          if (dtoFields.length > 0) {
            const bodyRows = dtoFields.map((f) => ({
              id: crypto.randomUUID(),
              key: f.name,
              value: f.default_value ?? '',
              enabled: true,
            }))
            updateStep(key, { bodyMode: 'form', bodyRows, bodyText: bodyRowsToText(bodyRows) })
          }
        }
      } catch {
        // Best-effort prefill — the picked endpoint/url/method above are already applied either way.
      }
    }

    // Finding 15 — surface *why* Headers/Body stayed empty (no saved Example to prefill
    // from) instead of silently reading as a broken prefill feature.
    setNoExampleHint((h) => ({ ...h, [key]: !defaultExample && !usedEndpointRequest }))
  }

  // Seed this tab's draft once (idempotent — a no-op if the tab already has one from a
  // prior mount), then apply the `initialEndpoint` cross-link exactly once ever for this
  // tab. `draftAlreadyExisted` (computed above, before this effect ran) is what makes this
  // safe across remounts: a re-visit of an already-seeded tab does not re-fetch/re-apply
  // the endpoint prefill on top of whatever the user has since edited.
  useEffect(() => {
    seedScenarioDraft(tabId, initialForm, isEditMode ? undefined : initialTemplate)
    // A new Workflow's steps (a starter template's, or the one an endpoint's Add to Workflow made) are
    // empty and open; only a saved workflow's steps start closed.
    if (!draftAlreadyExisted && !isEditMode) setCollapsedKeys(() => [])
    if (!draftAlreadyExisted && !isEditMode) {
      initialEndpoints?.forEach((endpoint, i) => void handleEndpointSelect(initialForm.steps[i].key, endpoint))
    }
    // An append seed is left for the effect below, which also serves a tab whose draft already exists.
    if (!draftAlreadyExisted && !useUIStore.getState().pendingScenarioSeed[tabId]?.appendEndpoints) {
      clearPendingScenarioSeed(tabId)
    }
    // Deliberately runs once per tab id — re-running on suite/initialEndpoints identity
    // churn (e.g. a background refetch of the suite list) would fight the seed-once guard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId])

  // "Add to existing workflow": each endpoint becomes one new open step on this workflow's draft,
  // prefilled like a picked endpoint. Consumed from the store right here (so a remount or a second
  // effect run can't add it twice) and watched live, so it also reaches a draft the tab already
  // held, or a tab that was open and showing Edit when the endpoint was added. Edits stay untouched.
  const appendEndpoints = useUIStore((s) => s.pendingScenarioSeed[tabId]?.appendEndpoints)
  const hasDraft = !!draft
  const scrollToStepKeyRef = useRef<string | null>(null)
  useEffect(() => {
    const pending = useUIStore.getState().pendingScenarioSeed[tabId]?.appendEndpoints
    if (!pending?.length || !useUIStore.getState().scenarioDrafts[tabId]) return
    clearPendingScenarioSeed(tabId)
    const added = pending.map((endpoint) => ({ endpoint, step: newStepDraft() }))
    setForm((s) => ({ ...s, steps: [...s.steps, ...added.map((a) => a.step)] }))
    added.forEach(({ endpoint, step }) => void handleEndpointSelect(step.key, endpoint))
    scrollToStepKeyRef.current = added[added.length - 1].step.key
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fires on a new seed only; the handlers are re-created each render
  }, [tabId, appendEndpoints, hasDraft])

  // Once the appended step's card is on screen, bring it into view (a long workflow opens at the top).
  useEffect(() => {
    const key = scrollToStepKeyRef.current
    if (!key) return
    const card = document.querySelector(`[data-step-key="${key}"]`)
    if (!card) return
    scrollToStepKeyRef.current = null
    card.scrollIntoView?.({ block: 'nearest' })
  })

  // A step's Send is a real request: a write method at a production-like environment asks
  // first, once per login session, like the endpoint Send (UX-env-prod-send-unguarded). A body
  // that isn't valid JSON sends nothing, so it goes straight to handleDryRun's error.
  const { guard: guardProductionRun, dialog: productionRunDialog } = useProductionRunGuard(projectId)
  const resolveInheritedAuth = useInheritedAuthResolver(projectId)
  const { data: authAreas } = useAuthAreas(projectId)
  function requestDryRun(step: StepDraft) {
    // A missing file sends nothing either, so there is nothing to confirm.
    if (stepRequestBody(step) === undefined || draftStepMissingFile(step)) {
      void handleDryRun(step)
      return
    }
    guardProductionRun({ kind: 'send', method: step.method }, () => void handleDryRun(step))
  }

  async function handleDryRun(step: StepDraft) {
    const headers = headerRowsToRecord(step.headers)
    const body = stepRequestBody(step)
    if (body === undefined) {
      setDryRunResults((r) => ({ ...r, [step.key]: { status: 'error', error: 'Body must be valid JSON.' } }))
      return
    }
    const missingFile = draftStepMissingFile(step)
    if (missingFile) {
      setDryRunResults((r) => ({ ...r, [step.key]: { status: 'error', error: missingFile } }))
      return
    }

    setDryRunResults((r) => ({ ...r, [step.key]: { status: 'sending' } }))

    // Same scope set useRunScenarioSuite.ts builds per-step, with this workflow's own values
    // (WF-06: what its steps last extracted, from a Send here or a Run) in place of a run's
    // Shared Thread Variables pool — so step 1's Send feeds step 2's. Only names an *earlier*
    // step still extracts into workflow scope count, the same rule as this step's chips and the
    // Run's pre-flight: a stale value can't shadow a variable the rule now writes to, and a
    // step can't read what only a later step extracts.
    const envScope = buildEnvironmentScope(envVarRows, projectVarRows)
    const projectScope = buildVariableMap(projectVarRows.map((v) => ({ key: v.key, value: v.value ?? '' })))
    const pool = useScenarioRunStore.getState().workflowVariables[tabId] ?? NO_WORKFLOW_VALUES
    const steps = form?.steps ?? []
    const earlierSteps = steps.slice(0, Math.max(steps.findIndex((s) => s.key === step.key), 0))
    const workflowScope: Record<string, string> = {}
    for (const key of workflowVariableNames(earlierSteps)) {
      if (key in pool) workflowScope[key] = pool[key]
    }
    const scopes = [workflowScope, overrideScope, envScope, projectScope, globalScope]

    const sendsBody = BODY_METHODS.has(step.method)
    const rawBody = sendsBody && !isFileBodyMode(step.bodyMode) && body ? JSON.stringify(body) : null
    const explicitHeaders = Object.entries(headers).map(([key, value]) => ({ key, value }))

    // Shared by every request builder (Send, Workflow real run, Workflow dry run) so
    // auth-vs-header precedence, Content-Type precedence, and header de-duplication can
    // never diverge between them again (2026-08-17 audit §2.0/§9 Q1).
    const inherited = resolveInheritedAuth(step.mode === 'endpoint' ? step.endpointId : null, step.authType === 'inherit' ? step.authLoginId : null)
    const { request } = buildExecutionRequest({
      method: step.method,
      url: stepRequestUrl(step),
      pathParams: step.pathParams,
      rawBody,
      multipartRows: sendsBody && step.bodyMode === 'multipart' ? step.multipartRows : null,
      binaryRow: sendsBody && step.bodyMode === 'binary' ? binaryRowOf(step.multipartRows) : null,
      explicitHeaders,
      scopes,
      authType: step.authType,
      authConfig: step.authConfig,
      // `inherit` sends the viewer's active login in the step endpoint's area (ADR 039), as a Run does.
      projectDefaultAuthType: inherited.authType,
      projectDefaultAuthConfig: inherited.authConfig,
      projectDefaultHeaders,
      baseUrl: project?.base_url ?? '',
    })
    const { url, headers: headersOut, body: bodyOut } = request

    const epoch = scenarioSessionEpoch()
    const waitSeconds = await savedWaitSeconds(queryClient, projectId, step.endpointId)
    const credentialHeaders = authInjectionKeys(step.authType, step.authConfig, inherited.authType, inherited.authConfig).headers
    const { multipart, binary } = request
    const result = await dispatch({ method: step.method, url, headers: headersOut, body: bodyOut, multipart, binary }, { waitSeconds, credentialHeaders })

    // Finding 10 (🔴 critical) — a dry run is a real request with a real response, so its
    // `extract` rules must persist through the exact same upsert mutations the real Run
    // path (`useRunScenarioSuite.ts`) already calls, not just populate this view's local
    // dry-run display. Without this, a chain of dry runs can look fully green while every
    // extracted variable silently stays stale.
    // A logout while the Send was in flight drops what it extracted (`scenarioSessionEpoch`).
    if (result.response.status !== 0 && epoch === scenarioSessionEpoch()) {
      const rules = extractRowsToRules(step.extract)
      if (rules) {
        const writes = splitExtractedByScope(rules, extractVariables(rules, result.response.body))
        mergeWorkflowVariables(tabId, writes.workflow)
        for (const { key, value, scope } of writes.persisted) {
          if (scope === 'global') {
            upsertGlobalVariable.mutate({ key, value })
          } else if (scope === 'project') {
            upsertProjectVariable.mutate({ key, value })
          } else {
            upsertEnvVariable.mutate({ key, value })
          }
        }
      }
    }

    setDryRunResults((r) => ({
      ...r,
      [step.key]:
        result.response.status === 0
          ? { status: 'error', error: result.response.statusText, requestUrl: url }
          : {
              status: 'done',
              requestUrl: url,
              responseStatus: result.response.status,
              durationMs: result.response.durationMs,
              bodyPreview:
                result.response.body.length > 200
                  ? `${result.response.body.slice(0, 200)}…`
                  : result.response.body,
              responseBody: result.response.body,
            },
    }))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    saveWorkflow()
  }

  function saveWorkflow() {
    setStepParseError(null)
    if (!form) return
    const trimmedName = form.name.trim()
    if (!trimmedName) return

    const built = buildSuitePayload(form)
    if ('error' in built) {
      setStepParseError(built.error)
      // The step the message names opens (its tab carries the warning), not left closed out of sight.
      setCollapsedKeys((keys) => keys.filter((key) => key !== built.stepKey))
      return
    }
    // A Run as login deleted since this draft was loaded would be a 422 on save; it already reads as the
    // active login in the picker, so it saves as that (ADR 039 §7). Left alone until the areas load.
    const knownLogins = authAreas ? new Set(authAreas.flatMap((area) => area.logins.map((login) => login.id))) : null
    const payload = {
      ...built.payload,
      steps: built.payload.steps.map((step) =>
        step.auth_login_id && knownLogins && !knownLogins.has(step.auth_login_id) ? { ...step, auth_login_id: null } : step,
      ),
    }

    // A save re-creates every step: the draft and its picked files take the saved ids, where Run looks.
    const adopt = (saved: ScenarioSuite) => updateScenarioDraft(tabId, (d) => adoptSavedSteps(d, form.steps, saved.steps))
    const handleSaveSuccess = (saved: ScenarioSuite) => {
      // This view unmounts right after (Run view / new tab), so it can't clear the dot itself.
      setSaveStatus(tabId, 'saved')
      onSaved(saved)
    }
    if (isEditMode && suite) {
      updateSuite.mutate({ id: suite.id, payload, adopt }, { onSuccess: handleSaveSuccess })
    } else {
      createSuite.mutate({ payload, adopt }, { onSuccess: handleSaveSuccess })
    }
  }

  // Ctrl/Cmd+S saves like the header button, the way it does in an endpoint tab. The browser's own Save Page
  // dialog is always suppressed here; a save only fires when there is something to save and none is running.
  // This view is mounted only in the Workflow's edit view, so an endpoint tab's own listener never overlaps it.
  const onSaveShortcut = useEffectEvent(() => {
    if (hasUnsavedChanges && form?.name.trim() && !mutation.isPending) saveWorkflow()
  })
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault()
        onSaveShortcut()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  // One handler per action for every step card, never rebuilt per render, so a keystroke in one
  // step re-renders that card alone (UX-workflow-run-render-cost). Each runs the latest handler.
  const cardToggleCollapse = useStableCallback(toggleCollapsed)
  const cardUpdate = useStableCallback(updateStep)
  const cardRemove = useStableCallback(removeStep)
  const cardDuplicate = useStableCallback(handleDuplicateStep)
  const cardToggleMode = useStableCallback(toggleStepMode)
  const cardEndpointSelect = useStableCallback((key: string, endpoint: Endpoint) => void handleEndpointSelect(key, endpoint))
  const cardDryRun = useStableCallback(requestDryRun)
  const cardTouchField = useStableCallback(touchField)
  const cardDismissDetached = useStableCallback(handleDismissDetached)
  // Each step's `{{variable}}` suggestions depend on the steps before it, so they are rebuilt on
  // every edit; an unchanged list keeps its reference.
  const stepHeaderSuggestions = useStableContentByKey(
    Object.fromEntries(
      (form?.steps ?? []).map((step, index) => [
        step.key,
        stepVariableSuggestions(form?.steps ?? [], index, workflowValues, headerSuggestions),
      ]),
    ),
  )
  const stableExtractTargets = useStableContent(extractTargets)
  // Rebuilt by their hooks whenever a variable list reloads, though usually with the same data.
  const stableUrlContext = useStableContent(urlContext)
  const stableEnvironmentBases = useStableContent(environmentBases)
  const stableProjectDefaultHeaders = useStableContent(projectDefaultHeaders)

  if (!form) return null // seed effect hasn't committed yet — one-tick flash on first-ever mount

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {/* Save / Create stays pinned top right, so it is in reach however long the steps run. */}
        <div className="sticky top-0 z-10 -mx-4 -mt-4 flex items-center justify-between gap-2 border-b border-border bg-background px-4 py-2">
          <h2 className="text-sm font-medium">{isEditMode ? 'Edit Workflow' : 'New Workflow'}</h2>
          <Button type="submit" size="sm" className="h-7 text-xs" disabled={mutation.isPending || !form.name.trim()}>
            {mutation.isPending ? 'Saving…' : isEditMode ? 'Save' : 'Create'}
          </Button>
        </div>
        <div className="flex gap-2 items-end">
          <div className="flex flex-col gap-1.5 flex-1">
            <Label htmlFor="suite-name" className="text-xs text-muted-foreground">
              Workflow name
            </Label>
            <Input
              id="suite-name"
              className="h-8 text-xs"
              placeholder="Log in, then fetch profile"
              value={form.name}
              onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
              disabled={mutation.isPending}
            />
          </div>
          <div className="flex flex-col gap-1.5 flex-1">
            <Label htmlFor="suite-description" className="text-xs text-muted-foreground">
              Description
            </Label>
            <Input
              id="suite-description"
              className="h-8 text-xs"
              placeholder="What this Workflow checks"
              value={form.description}
              onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
              disabled={mutation.isPending}
            />
          </div>
        </div>

        <div className="flex gap-2">
          <div className="flex flex-col gap-1.5 w-32">
            <Tooltip>
              <TooltipTrigger render={<Label htmlFor="suite-thread-count" className="text-xs text-muted-foreground" />}>
                Threads
              </TooltipTrigger>
              <TooltipContent side="top" align="start">
                How many requests fire at once, per step.
              </TooltipContent>
            </Tooltip>
            <span id="suite-thread-count-hint" className="sr-only">How many requests fire at once, per step.</span>
            <Input
              id="suite-thread-count"
              aria-describedby="suite-thread-count-hint"
              type="number"
              min={1}
              max={50}
              className="h-8 text-xs"
              value={form.thread_count}
              onChange={(e) => setForm((s) => ({ ...s, thread_count: e.target.value }))}
              disabled={mutation.isPending}
            />
          </div>
          <div className="flex flex-col gap-1.5 w-44">
            <Tooltip>
              <TooltipTrigger render={<Label htmlFor="suite-delay-ms" className="text-xs text-muted-foreground" />}>
                Pause between steps (ms)
              </TooltipTrigger>
              <TooltipContent side="top" align="start">
                Pause between steps (not before the first). Threads in a step always fire together.
              </TooltipContent>
            </Tooltip>
            <span id="suite-delay-ms-hint" className="sr-only">Pause between steps (not before the first). Threads in a step always fire together.</span>
            <Input
              id="suite-delay-ms"
              aria-describedby="suite-delay-ms-hint"
              type="number"
              min={0}
              className="h-8 text-xs"
              value={form.delay_ms}
              onChange={(e) => setForm((s) => ({ ...s, delay_ms: e.target.value }))}
              disabled={mutation.isPending}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
              Steps
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={addStep}
              data-add-step=""
              disabled={mutation.isPending}
            >
              <Plus size={12} className="mr-1" />
              Add step
            </Button>
          </div>

          {form.steps.length === 0 && (
            <p className="text-xs text-muted-foreground">No steps yet — add at least one request to run.</p>
          )}

          <DndContext
            sensors={sensors}
            collisionDetection={collisionDetection}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            accessibility={{ announcements }}
          >
            <SortableContext items={form.steps.map((s) => s.key)} strategy={verticalListSortingStrategy}>
              {form.steps.map((step, index) => (
                <ScenarioStepCard
                  key={step.key}
                  step={step}
                  index={index}
                  projectId={projectId}
                  isPending={mutation.isPending}
                  isCollapsed={collapsedKeys.includes(step.key)}
                  dryRun={dryRunResults[step.key]}
                  touched={fieldTouched[step.key]}
                  noExampleHint={!!noExampleHint[step.key]}
                  headerSuggestions={stepHeaderSuggestions[step.key]}
                  extractTargets={stableExtractTargets}
                  personalWrites={!!project && !canEditProject(project)}
                  hasEnvironment={activeEnvironmentId != null}
                  projectDefaultHeaders={stableProjectDefaultHeaders}
                  suiteThreadCount={form.thread_count}
                  suiteDelayMs={form.delay_ms}
                  urlContext={stableUrlContext}
                  environmentBases={stableEnvironmentBases}
                  onToggleCollapse={cardToggleCollapse}
                  onUpdate={cardUpdate}
                  onRemove={cardRemove}
                  onDuplicate={cardDuplicate}
                  onToggleMode={cardToggleMode}
                  onEndpointSelect={cardEndpointSelect}
                  onDryRun={cardDryRun}
                  onTouchField={cardTouchField}
                  onDismissDetached={
                    suite?.steps.some((saved) => saved.id === step.key && saved.detached_from)
                      ? cardDismissDetached
                      : undefined
                  }
                  isDismissingDetached={dismissDetached.isPending}
                />
              ))}
            </SortableContext>
          </DndContext>
        </div>

        {stepParseError && (
          <p className="text-xs text-red-700 dark:text-red-400 leading-tight" role="alert">
            {stepParseError}
          </p>
        )}
        {errorMessage && (
          <p className="text-xs text-red-700 dark:text-red-400 leading-tight" role="alert">
            {errorMessage}
          </p>
        )}
      </form>
      {productionRunDialog}
    </div>
  )
}
