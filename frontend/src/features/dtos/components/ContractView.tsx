import { useMemo, useState } from 'react'
import { FileCode2, Info, Layers } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { RestrictedAccessNotice } from '@/components/RestrictedAccessNotice'
import { ManagedBySyncNotice } from '@/components/ManagedBySyncNotice'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useIsSourceManaged } from '@/features/projects/queries/useProjectIntegrations'
import { DTOManager } from './DTOManager'
import { GenerateDTODialog } from './GenerateDTODialog'
import { QueryParamEnvironments } from './QueryParamEnvironments'
import { ContractSectionHeader } from './ContractSectionHeader'
import { ResourceContractTree } from '@/features/resources/components/ResourceContractTree'
import { ResourceLinker } from '@/features/resources/components/ResourceLinker'
import { ResourceUsedBy } from '@/features/resources/components/ResourceUsedBy'
import { ResponseShapeDifferences, ResponseShapeSection } from '@/features/resources/components/ResponseShapeSection'
import { ExtractResourceDialog } from '@/features/resources/components/ExtractResourceDialog'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { useFieldListForResource } from '@/features/fields/queries/useFieldList'
import { useDTOQuery } from '@/features/dtos/queries/useDTOQuery'
import { useUIStore } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import { useEndpointFieldComparison } from '@/hooks/useEndpointFieldComparison'
import { isUnderData } from '@/lib/responseContract'
import { parseJsonContainer } from '@/lib/readableJson'
import { listResponseShape } from '@/lib/wrappedList'
import type { Endpoint } from '@/types/endpoint'

interface ContractViewProps {
  endpoint: Endpoint
  tabId: string
  canEdit: boolean
  /** Switch the workspace to the Examples view for this endpoint's saved examples; rendered only when given. */
  onOpenExamples?: () => void
}

const RESPONSE_INFO =
  'The shape your API returns. Postboy checks every live response against it and flags drift. One Resource can serve many endpoints; the shape controls say how this endpoint wraps it.'

/** The old empty-tab explanation, now behind the "What is a contract?" control — one copy feeds both the
 *  tooltip and its `sr-only` mirror, so the words never drift apart. Editor-only sentences only appear
 *  when there is something to edit. */
const CONTRACT_ABOUT =
  'Contracts catch bad requests and drifted responses automatically — before your users do. A Request Schema describes what your API expects in the body. A Response Resource describes what it returns, so Postboy can flag drift — when a live response stops matching what you documented.'

const CONTRACT_BUILD =
  'The data already exists in your last request and response; build the contract instead of typing it by hand.'

const CONTRACT_UNLOCK =
  'Add a request body, or get a 2xx JSON response in the Run tab, to unlock either action.'

export function ContractView({
  endpoint,
  tabId,
  canEdit: canEditProject,
  onOpenExamples,
}: ContractViewProps) {
  // A source-managed endpoint's contract is sync's source layer, read-only here (ADR 038 §2).
  const managed = useIsSourceManaged(endpoint)
  const canEdit = canEditProject && !managed
  const { data: resources = [] } = useResourceList(endpoint.project_id)
  const { data: dto, isLoading: dtoLoading } = useDTOQuery(endpoint.id)
  const linkedResource = endpoint.resource_id
    ? (resources.find((r) => r.id === endpoint.resource_id) ?? null)
    : null
  const { data: resourceFields } = useFieldListForResource(linkedResource?.id ?? null)
  // Field-level differences across Source Sync environments (ADR 031 §7); null unless two or more have it.
  const environments = useEndpointFieldComparison(endpoint, linkedResource)

  const body = useUIStore((s) => s.requestDrafts[tabId]?.body ?? '')
  const response = useExecutionStore((s) => s.tabs[tabId]?.response ?? null)
  // Only a 2xx JSON object/array has a shape to save — same gate as the Run view's
  // "Save as Resource" (2026-10-05 UX audit UX-response-extract-nonjson).
  const responseBody = response?.body
  const responseHasJsonShape = useMemo(() => !!responseBody && parseJsonContainer(responseBody).ok, [responseBody])
  const hasSuccessResponse = !!response && response.status >= 200 && response.status < 300 && responseHasJsonShape
  const hasBody = !!body.trim()
  // A list response links its Resource as a List in the same save (inside `data` for a {data:[…]} body).
  const linkListShape = useMemo(
    () => (hasSuccessResponse && responseBody ? listResponseShape(responseBody) : null),
    [hasSuccessResponse, responseBody],
  )

  const [generateOpen, setGenerateOpen] = useState(false)
  const [extractOpen, setExtractOpen] = useState(false)

  const showGuidedEmptyState = !dtoLoading && !dto && !linkedResource

  // The explainer behind "What is a contract?": one string for both the tooltip and its sr-only mirror.
  const contractExplainer = () =>
    [CONTRACT_ABOUT, canEdit && CONTRACT_BUILD, canEdit && !hasBody && !hasSuccessResponse && CONTRACT_UNLOCK]
      .filter(Boolean)
      .join(' ')

  return (
    // No ambient texture here: this view is data the user reads field by field (DESIGN.md).
    <div className="h-full overflow-y-auto">
      <div className="flex flex-col gap-6 px-5 py-4 max-w-5xl">
        {!canEditProject && <RestrictedAccessNotice resource="contracts" />}
        {canEditProject && managed && (
          <ManagedBySyncNotice>
            Every push writes this contract from the code: the request schema and the response
            Resource and its shape. It&apos;s read-only here; change it in the code and the next push
            brings it in.
          </ManagedBySyncNotice>
        )}

        {showGuidedEmptyState && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">No contract yet</h2>
              <Tooltip>
                <TooltipTrigger
                  className="h-6 shrink-0 flex items-center gap-1 rounded-md border-0 bg-transparent px-1 text-[11px] text-muted-foreground hover:text-foreground"
                  aria-describedby="contract-empty-info"
                >
                  <Info size={12} aria-hidden="true" />
                  What is a contract?
                </TooltipTrigger>
                <TooltipContent side="bottom" align="start" className="max-w-sm leading-relaxed">
                  {contractExplainer()}
                </TooltipContent>
              </Tooltip>
              <span id="contract-empty-info" className="sr-only">{contractExplainer()}</span>
            </div>

            {canEdit && (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={hasBody || !hasSuccessResponse ? 'default' : 'outline'}
                  className="h-7 px-3 text-xs"
                  onClick={() => setGenerateOpen(true)}
                  disabled={!hasBody}
                >
                  <FileCode2 size={12} />
                  Build from the request body
                </Button>
                <Button
                  size="sm"
                  variant={!hasBody && hasSuccessResponse ? 'default' : 'outline'}
                  className="h-7 px-3 text-xs"
                  onClick={() => setExtractOpen(true)}
                  disabled={!hasSuccessResponse}
                >
                  <Layers size={12} />
                  Build from the last response
                </Button>
              </div>
            )}
          </div>
        )}

        <DTOManager
          endpointId={endpoint.id}
          tabId={tabId}
          canEdit={canEdit}
          hideEmptyState={showGuidedEmptyState}
          environments={environments?.request}
          method={endpoint.method}
        />

        {environments && <QueryParamEnvironments params={environments.queryParams} reference={environments.reference} />}

        <div className="h-px bg-border/50" aria-hidden="true" />

        <section aria-labelledby="contract-response-heading" className="flex flex-col gap-2.5">
          <ContractSectionHeader
            id="contract-response-heading"
            title="Response"
            info={RESPONSE_INFO}
            meta={
              <>
                <ResourceLinker
                  endpoint={endpoint}
                  resources={resources}
                  canEdit={canEdit}
                  canEditResources={canEditProject}
                  onOpenExamples={onOpenExamples}
                  listShape={linkListShape}
                />
                {linkedResource && resourceFields && (
                  <span className="text-xs text-muted-foreground">
                    {resourceFields.length} {linkedResource.parent_id ? 'own ' : ''}field{resourceFields.length === 1 ? '' : 's'}
                  </span>
                )}
                {linkedResource && <ResourceUsedBy endpoint={endpoint} resource={linkedResource} resources={resources} />}
              </>
            }
          />
          {/* Without a linked Resource the shape section is hidden, but an environment that returns one still differs. */}
          {!linkedResource && environments && <ResponseShapeDifferences differences={environments.shapeDifferences} />}
          {linkedResource && (
            <ResponseShapeSection
              endpoint={endpoint}
              resource={linkedResource}
              canEdit={canEdit}
              environments={environments?.response}
              shapeDifferences={environments?.shapeDifferences}
            >
              <ResourceContractTree
                // A different Resource starts with a fresh filter and expansion.
                key={linkedResource.id}
                resourceId={linkedResource.id}
                allResources={resources}
                environments={environments?.resource}
                controls
                canEditResources={canEditProject}
                envelope={{
                  underData: isUnderData(endpoint),
                  isList: endpoint.response_shape !== 'single',
                  isPaginated: endpoint.response_shape === 'paginated',
                }}
              />
            </ResponseShapeSection>
          )}
        </section>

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
    </div>
  )
}
