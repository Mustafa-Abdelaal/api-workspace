import { useMemo, useState } from 'react'
import { FileCode2, Layers } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { RestrictedAccessNotice } from '@/components/RestrictedAccessNotice'
import { ManagedBySyncNotice } from '@/components/ManagedBySyncNotice'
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
import type { Endpoint } from '@/types/endpoint'

interface ContractViewProps {
  endpoint: Endpoint
  tabId: string
  canEdit: boolean
}

const RESPONSE_INFO =
  'The shape your API returns. Postboy checks every live response against it and flags drift. One Resource can serve many endpoints; the shape controls say how this endpoint wraps it.'

export function ContractView({ endpoint, tabId, canEdit: canEditProject }: ContractViewProps) {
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

  const [generateOpen, setGenerateOpen] = useState(false)
  const [extractOpen, setExtractOpen] = useState(false)

  // Nothing configured yet — teach instead of presenting two bare, unrelated empty panels.
  const showGuidedEmptyState = !dtoLoading && !dto && !linkedResource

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
            <div className="flex flex-col gap-1">
              <p className="text-sm text-foreground font-semibold">
                Contracts catch bad requests and drifted responses automatically — before your users do.
              </p>
              <p className="text-xs text-muted-foreground leading-relaxed max-w-prose">
                A <span className="font-mono text-foreground">Request Schema</span> describes what your API
                expects in the body. A <span className="font-mono text-foreground">Response Resource</span>{' '}
                describes what it returns, so Postboy can flag <span className="font-mono text-foreground">drift</span> — when
                a live response stops matching what you documented.
                {canEdit &&
                  ' The data already exists in your last request and response; generate the contract instead of typing it by hand.'}
              </p>
            </div>

            {/* Annotated example */}
            <div className="max-w-md rounded-md border border-border/60 bg-muted/30 px-3 py-2 font-mono text-[11px] leading-relaxed">
              <div className="text-muted-foreground">{'{'}</div>
              <div className="pl-3">
                <span className="text-foreground">"id"</span>
                <span className="text-muted-foreground ml-2">integer</span>
                <span className="text-muted-foreground ml-2">// inferred from your JSON</span>
              </div>
              <div className="pl-3">
                <span className="text-foreground">"email"</span>
                <span className="text-muted-foreground ml-2">string</span>
              </div>
              <div className="text-muted-foreground">{'}'}</div>
            </div>

            {canEdit && (
              <div className="flex items-center gap-2">
                {/* The one action that can run right now is the primary one — a GET has no body, so
                    "Generate from body" used to be a permanently disabled primary button there. */}
                <Button
                  size="sm"
                  variant={hasBody || !hasSuccessResponse ? 'default' : 'outline'}
                  className="h-7 px-3 text-xs"
                  onClick={() => setGenerateOpen(true)}
                  disabled={!hasBody}
                >
                  <FileCode2 size={12} />
                  Generate from body
                </Button>
                <Button
                  size="sm"
                  variant={!hasBody && hasSuccessResponse ? 'default' : 'outline'}
                  className="h-7 px-3 text-xs"
                  onClick={() => setExtractOpen(true)}
                  disabled={!hasSuccessResponse}
                >
                  <Layers size={12} />
                  Save last response as Resource
                </Button>
              </div>
            )}
            {canEdit && !hasBody && !hasSuccessResponse && (
              <p className="text-[11px] text-muted-foreground">
                Add a request body, or get a 2xx JSON response in the Run tab, to unlock either action.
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
                <ResourceLinker endpoint={endpoint} resources={resources} canEdit={canEdit} canEditResources={canEditProject} />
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
