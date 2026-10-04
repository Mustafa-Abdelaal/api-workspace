import { useMemo, useState } from 'react'
import { FileCode2, Layers, Plus, Workflow } from 'lucide-react'
import { AmbientTexture } from '@/components/AmbientTexture'
import { Button } from '@/components/ui/button'
import { RestrictedAccessNotice } from '@/components/RestrictedAccessNotice'
import { DTOManager } from './DTOManager'
import { GenerateDTODialog } from './GenerateDTODialog'
import { QueryParamEnvironments } from './QueryParamEnvironments'
import { ResourceContractTree } from '@/features/resources/components/ResourceContractTree'
import { ResourceLinker } from '@/features/resources/components/ResourceLinker'
import { ResponseShapeDifferences, ResponseShapeSection } from '@/features/resources/components/ResponseShapeSection'
import { ExtractResourceDialog } from '@/features/resources/components/ExtractResourceDialog'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { useDTOQuery } from '@/features/dtos/queries/useDTOQuery'
import { useUIStore } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import { useScenarioSuiteList } from '@/features/scenarios/queries/useScenarioSuiteList'
import { useEndpointFieldComparison } from '@/hooks/useEndpointFieldComparison'
import type { Endpoint } from '@/types/endpoint'

interface ContractViewProps {
  endpoint: Endpoint
  tabId: string
  canEdit: boolean
}

export function ContractView({ endpoint, tabId, canEdit }: ContractViewProps) {
  const { data: resources = [] } = useResourceList(endpoint.project_id)
  const { data: dto, isLoading: dtoLoading } = useDTOQuery(endpoint.id)
  const linkedResource = endpoint.resource_id
    ? (resources.find((r) => r.id === endpoint.resource_id) ?? null)
    : null
  // Field-level differences across Source Sync environments (ADR 031 §7); null unless two or more have it.
  const environments = useEndpointFieldComparison(endpoint, linkedResource)

  const body = useUIStore((s) => s.requestDrafts[tabId]?.body ?? '')
  const response = useExecutionStore((s) => s.tabs[tabId]?.response ?? null)
  const hasSuccessResponse = !!response && response.status >= 200 && response.status < 300

  const [generateOpen, setGenerateOpen] = useState(false)
  const [extractOpen, setExtractOpen] = useState(false)
  const openTab = useUIStore((s) => s.openTab)
  const setScenarioTabViewMode = useUIStore((s) => s.setScenarioTabViewMode)
  const setPendingScenarioSeed = useUIStore((s) => s.setPendingScenarioSeed)

  // Workflow-as-a-Tab (P2-7) — opens a new Workflow tab pre-seeded with this Endpoint,
  // instead of the dialog ScenarioSuiteFormModal used to open. `tabId` is a client-only
  // temp uuid until the user saves — see store.ts's `scenarioDrafts`/`pendingScenarioSeed`.
  function handleAddToWorkflow() {
    const tabId = crypto.randomUUID()
    setPendingScenarioSeed(tabId, { initialEndpoint: endpoint })
    openTab({ type: 'scenario', id: tabId, endpointId: '', projectId: endpoint.project_id })
    setScenarioTabViewMode(tabId, 'edit')
  }

  // P1-14 — "Used in N Workflows" reuses the already-loaded scenario_steps.endpoint_id link;
  // no new query, no new data model (useScenarioSuiteList already eager-loads `steps`).
  const { data: scenarioSuites = [] } = useScenarioSuiteList(endpoint.project_id)
  const workflowCount = useMemo(
    () => scenarioSuites.filter((suite) => suite.steps.some((step) => step.endpoint_id === endpoint.id)).length,
    [scenarioSuites, endpoint.id],
  )

  // Nothing configured yet — teach instead of presenting two bare, unrelated empty panels.
  const showGuidedEmptyState = !dtoLoading && !dto && !linkedResource

  return (
    <div className="relative isolate flex flex-col gap-0 divide-y divide-border h-full overflow-y-auto">
      <AmbientTexture />
      {!canEdit && (
        <div className="p-4">
          <RestrictedAccessNotice resource="contracts" />
        </div>
      )}

      <div className="p-4 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Workflow size={12} />
          {workflowCount > 0 ? (
            <span>
              Used in {workflowCount} workflow{workflowCount === 1 ? '' : 's'}
            </span>
          ) : (
            <span className="text-muted-foreground">Not used in any workflow yet</span>
          )}
        </span>
        {canEdit && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2.5 text-xs"
            onClick={handleAddToWorkflow}
          >
            <Plus size={11} />
            Add to Workflow
          </Button>
        )}
      </div>

      {showGuidedEmptyState && (
        <div className="p-4 flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <p className="text-xs text-foreground font-medium">
              Contracts catch bad requests and drifted responses automatically — before your users do.
            </p>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              A <span className="font-mono text-foreground/80">Request Schema</span> describes what your API
              expects in the body. A <span className="font-mono text-foreground/80">Response Resource</span>{' '}
              describes what it returns, so Postboy can flag <span className="font-mono text-foreground/80">drift</span> — when
              a live response stops matching what you documented. The data already exists in your last
              request and response; generate the contract instead of typing it by hand.
            </p>
          </div>

          {/* Annotated example */}
          <div className="rounded border border-border/60 bg-muted/20 p-2.5 font-mono text-[10px] leading-relaxed">
            <div className="text-muted-foreground">{'{'}</div>
            <div className="pl-3">
              <span className="text-foreground">"id"</span>
              <span className="text-orange-700 dark:text-orange-400 ml-2">integer</span>
              <span className="text-muted-foreground ml-2">// inferred from your JSON</span>
            </div>
            <div className="pl-3">
              <span className="text-foreground">"email"</span>
              <span className="text-blue-600 dark:text-blue-400 ml-2">string</span>
            </div>
            <div className="text-muted-foreground">{'}'}</div>
          </div>

          {canEdit && (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                className="h-7 px-3 text-xs"
                onClick={() => setGenerateOpen(true)}
                disabled={!body.trim()}
              >
                <FileCode2 size={11} />
                Generate from body
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-3 text-xs"
                onClick={() => setExtractOpen(true)}
                disabled={!hasSuccessResponse}
              >
                <Layers size={11} />
                Extract from last response
              </Button>
            </div>
          )}
          {canEdit && !body.trim() && !hasSuccessResponse && (
            <p className="text-[10px] text-muted-foreground">
              Add a request body or run the request once in the Run tab to unlock either action.
            </p>
          )}
        </div>
      )}

      <DTOManager
        endpointId={endpoint.id}
        tabId={tabId}
        canEdit={canEdit}
        hideEmptyState={showGuidedEmptyState}
        environments={environments?.request}
      />

      {environments && <QueryParamEnvironments params={environments.queryParams} reference={environments.reference} />}

      <div className="p-4 flex flex-col gap-2">
        <ResourceLinker endpoint={endpoint} resources={resources} canEdit={canEdit} />
        {/* Without a linked Resource the shape section is hidden, but an environment that returns one still differs. */}
        {!linkedResource && environments && <ResponseShapeDifferences differences={environments.shapeDifferences} />}
        {linkedResource && (
          <ResponseShapeSection
            endpoint={endpoint}
            resource={linkedResource}
            canEdit={canEdit}
            environments={environments?.response}
            shapeDifferences={environments?.shapeDifferences}
          />
        )}
        {linkedResource && (
          <ResourceContractTree
            resourceId={linkedResource.id}
            allResources={resources}
            environments={environments?.resource}
          />
        )}
      </div>

      <GenerateDTODialog
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        endpointId={endpoint.id}
        existingDtoId={dto?.id}
        bodySource={body}
      />
      <ExtractResourceDialog
        open={extractOpen}
        onClose={() => setExtractOpen(false)}
        tabId={tabId}
        endpointId={endpoint.id}
        endpointName={endpoint.name}
        projectId={endpoint.project_id}
      />
    </div>
  )
}
