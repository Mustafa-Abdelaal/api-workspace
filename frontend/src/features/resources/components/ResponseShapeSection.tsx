import { Braces } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { FieldTable } from '@/features/fields/components/FieldTable'
import { useUpdateResponseShape } from '@/features/endpoints/queries/useUpdateResponseShape'
import { fieldListForEndpointQueryKey, useFieldListForEndpoint } from '@/features/fields/queries/useFieldList'
import { useCreateBatchFieldsForEndpoint, useDeleteField, useUpdateField } from '@/features/fields/queries/useFieldMutations'
import { describeResponseShape, isUnderData } from '@/lib/responseContract'
import type { Endpoint, ResponseShape } from '@/types/endpoint'
import type { Resource } from '@/types/resource'
import type { FieldComparison } from '@/lib/sourceFieldDiff'
import type { TaggedEnvironment } from '@/lib/sourcePresence'

const SHAPES: { value: ResponseShape; label: string }[] = [
  { value: 'single', label: 'Single object' },
  { value: 'list', label: 'List' },
  { value: 'paginated', label: 'Paginated list' },
]

interface ResponseShapeSectionProps {
  endpoint: Endpoint
  /** The linked Resource, named in the outline. */
  resource: Resource
  canEdit: boolean
  /** Extra response fields as each Source Sync environment has them (ADR 031 §7). */
  environments?: FieldComparison | null
  /** Environments that return the response differently from what is set here. */
  shapeDifferences?: { env: TaggedEnvironment; text: string }[]
}

/**
 * How the endpoint returns its Resource (ADR 030): one object, a list or a Laravel paginator
 * response, whether it sits under `data`, and the keys the endpoint returns beside it. The outline
 * shows the root of the response in plain rows, so the shape never has to be read as JSON.
 */
export function ResponseShapeSection({ endpoint, resource, canEdit, environments, shapeDifferences = [] }: ResponseShapeSectionProps) {
  const updateShape = useUpdateResponseShape(endpoint.project_id)
  const { data: extras, isLoading } = useFieldListForEndpoint(endpoint.id)
  const createBatch = useCreateBatchFieldsForEndpoint(endpoint.id)
  const updateField = useUpdateField(fieldListForEndpointQueryKey(endpoint.id))
  const deleteField = useDeleteField(fieldListForEndpointQueryKey(endpoint.id))

  const isPaginated = endpoint.response_shape === 'paginated'
  const isList = endpoint.response_shape !== 'single'
  const underData = isUnderData(endpoint)
  const resourceLabel = `${resource.name}${isList ? '[]' : ''}`
  const extrasCanLive = underData || !isList

  return (
    <div className="flex flex-col gap-2 pt-2 border-t border-border/50">
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center gap-1.5">
          <Braces size={12} className="text-muted-foreground" />
          <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
            Response shape
          </span>
        </div>
        <p className="text-[11px] text-muted-foreground">
          How the endpoint returns the Resource, so one Resource can serve every endpoint that returns it.
        </p>
      </div>

      {canEdit ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center" role="group" aria-label="Response shape">
            {SHAPES.map(({ value, label }, i) => (
              <button
                key={value}
                type="button"
                aria-pressed={endpoint.response_shape === value}
                aria-disabled={updateShape.isPending || undefined}
                onClick={() => {
                  // aria-disabled, not disabled: a focused control that becomes disabled drops keyboard focus.
                  if (endpoint.response_shape !== value && !updateShape.isPending) {
                    updateShape.mutate({ endpointId: endpoint.id, response_shape: value })
                  }
                }}
                className={cn(
                  'h-6 px-3 text-xs font-medium border border-border transition-colors aria-disabled:opacity-60',
                  i === 0 && 'rounded-l',
                  i === SHAPES.length - 1 && 'rounded-r',
                  i > 0 && 'border-l-0',
                  endpoint.response_shape === value
                    ? 'bg-muted/60 text-foreground'
                    : 'bg-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-start gap-2">
            <Checkbox
              id={`under-data-${endpoint.id}`}
              checked={underData}
              disabled={isPaginated}
              onCheckedChange={(checked) => {
                if (!updateShape.isPending) updateShape.mutate({ endpointId: endpoint.id, response_wrapped: checked === true })
              }}
              aria-labelledby={`under-data-label-${endpoint.id}`}
            />
            <div className="flex flex-col gap-0">
              <Label
                id={`under-data-label-${endpoint.id}`}
                className="text-xs"
                onClick={() => {
                  if (!isPaginated && !updateShape.isPending) {
                    updateShape.mutate({ endpointId: endpoint.id, response_wrapped: !endpoint.response_wrapped })
                  }
                }}
              >
                Returned under a <span className="font-mono">data</span> key
              </Label>
              <span className="text-[10px] text-muted-foreground">
                {isPaginated
                  ? 'A paginated response always has data, links and meta.'
                  : 'Laravel’s default. Turn off when the backend calls withoutWrapping().'}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <span className="text-xs text-foreground">{describeResponseShape(endpoint)}</span>
      )}

      <div className="flex flex-col gap-0.5" aria-label="Response outline">
        <span className="text-[10px] text-muted-foreground uppercase tracking-wide">The response is</span>
        {underData ? (
          <>
            <OutlineRow name="data" detail={resourceLabel} />
            {isPaginated && <OutlineRow name="links" detail="first, last, prev, next" note="paginator" />}
            {isPaginated && <OutlineRow name="meta" detail="current_page, per_page, total, …" note="paginator" />}
          </>
        ) : (
          <OutlineRow name={isList ? '[ ]' : '{ }'} detail={isList ? `a list of ${resource.name}` : `${resource.name}, fields at the root`} />
        )}
        {extrasCanLive && (extras ?? []).map((field) => (
          <OutlineRow key={field.id} name={field.name} detail={field.type} note="additional" />
        ))}
      </div>

      <ResponseShapeDifferences differences={shapeDifferences} />

      <div className="flex flex-col gap-1">
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
          Additional response fields
        </span>
        <p className="text-[11px] text-muted-foreground">
          {extrasCanLive
            ? 'Keys this endpoint returns next to the Resource, such as a status or a total. They belong to the endpoint, not the shared Resource.'
            : 'A list that is not under data is a bare array, so there is nowhere for extra keys to go.'}
        </p>
        <FieldTable
          fields={extras}
          isLoading={isLoading}
          canEdit={canEdit}
          onCreateBatch={(payloads) => createBatch.mutate(payloads)}
          onUpdate={(id, payload) => updateField.mutate({ id, payload })}
          onDelete={(id, onSuccess) => deleteField.mutate(id, { onSuccess })}
          isCreating={createBatch.isPending}
          isPending={updateField.isPending || deleteField.isPending}
          environments={environments}
          side="response"
          label="Additional response fields"
        />
      </div>
    </div>
  )
}

/** Environments that return the response another way than the row: "production: Paginated list under
 *  data" (ADR 031 §7). Also rendered by the Contract view when no Resource is linked. */
export function ResponseShapeDifferences({ differences }: { differences: { env: TaggedEnvironment; text: string }[] }) {
  if (differences.length === 0) return null

  return (
    <ul className="flex flex-col gap-0.5" aria-label="Response shape on other environments">
      {differences.map(({ env, text }) => (
        <li key={env.id} className="text-[11px] text-yellow-700 dark:text-yellow-400">
          <span className="font-medium">{env.name}:</span> {text}
        </li>
      ))}
    </ul>
  )
}

function OutlineRow({ name, detail, note }: { name: string; detail: string; note?: string }) {
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <span className="font-mono text-foreground/80 w-28 shrink-0 truncate">{name}</span>
      <span className="font-mono text-purple-700 dark:text-purple-400 truncate">{detail}</span>
      {note && <span className="text-[10px] text-muted-foreground">{note}</span>}
    </div>
  )
}
