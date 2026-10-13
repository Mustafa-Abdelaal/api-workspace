import { cn } from '@/lib/utils'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import type { ReactNode } from 'react'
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
  { value: 'single', label: 'Object' },
  { value: 'list', label: 'List' },
  { value: 'paginated', label: 'Paginated' },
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
  /** The response tree, rendered between the shape controls and the endpoint's extra keys. */
  children?: ReactNode
}

/**
 * How the endpoint returns its Resource (ADR 030): one object, a list or a Laravel paginator
 * response, whether it sits under `data`, and the keys the endpoint returns beside it. The response
 * tree passed as `children` draws the envelope itself (`data`, `links`, `meta`) in plain rows, so the
 * shape never has to be read as JSON — a separate outline above it used to repeat, and could
 * contradict, what the tree showed.
 */
export function ResponseShapeSection({ endpoint, resource, canEdit, environments, shapeDifferences = [], children }: ResponseShapeSectionProps) {
  const updateShape = useUpdateResponseShape(endpoint.project_id)
  const { data: extras, isLoading } = useFieldListForEndpoint(endpoint.id)
  const createBatch = useCreateBatchFieldsForEndpoint(endpoint.id)
  const updateField = useUpdateField(fieldListForEndpointQueryKey(endpoint.id))
  const deleteField = useDeleteField(fieldListForEndpointQueryKey(endpoint.id))

  const isPaginated = endpoint.response_shape === 'paginated'
  const isList = endpoint.response_shape !== 'single'
  const underData = isUnderData(endpoint)
  const extrasCanLive = underData || !isList
  const hasExtras = (extras?.length ?? 0) > 0
  const wrapHint = isPaginated
    ? 'A paginated response always has data, links and meta.'
    : 'The fields sit under a top-level data key. Laravel does this by default; untick it when the backend calls withoutWrapping().'

  return (
    <div className="flex flex-col gap-2">
      {canEdit ? (
        <div className="flex items-center gap-x-4 gap-y-2 flex-wrap">
          <div className="inline-flex p-0.5 gap-0.5 rounded-lg bg-muted/70" role="group" aria-label="Response shape">
            {SHAPES.map(({ value, label }) => (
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
                  'h-6 px-2.5 rounded-md text-xs transition-colors aria-disabled:opacity-60',
                  endpoint.response_shape === value
                    ? 'bg-background text-foreground font-medium shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2" title={wrapHint}>
            {/* The reason the box is locked (paginated) or when to untick it — announced with it,
                since a title alone never reaches keyboard or screen-reader users. */}
            <span id={`under-data-hint-${endpoint.id}`} className="sr-only">{wrapHint}</span>
            <Checkbox
              id={`under-data-${endpoint.id}`}
              checked={underData}
              disabled={isPaginated}
              onCheckedChange={(checked) => {
                if (!updateShape.isPending) updateShape.mutate({ endpointId: endpoint.id, response_wrapped: checked === true })
              }}
              aria-labelledby={`under-data-label-${endpoint.id}`}
              aria-describedby={`under-data-hint-${endpoint.id}`}
            />
            <Label
              id={`under-data-label-${endpoint.id}`}
              className="text-xs"
              onClick={() => {
                if (!isPaginated && !updateShape.isPending) {
                  updateShape.mutate({ endpointId: endpoint.id, response_wrapped: !endpoint.response_wrapped })
                }
              }}
            >
              Response is inside a <code className="font-mono px-1 rounded-sm bg-muted">data</code> key
            </Label>
          </div>
        </div>
      ) : (
        <span className="text-xs text-muted-foreground">{describeResponseShape(endpoint)}</span>
      )}

      <ResponseShapeDifferences differences={shapeDifferences} />

      {!underData && isList && (
        <p className="text-xs text-muted-foreground">
          The body is a bare list; each item is a <span className="font-mono text-foreground">{resource.name}</span>.
        </p>
      )}

      {children}

      {/* Keys the endpoint returns beside the Resource — they belong to this endpoint, not the shared
          Resource, so they keep their own editable table under the tree. */}
      {(extrasCanLive || hasExtras) && (
        <div className="flex flex-col gap-1">
          {!extrasCanLive && (
            <p className="text-xs text-muted-foreground">
              A bare list has nowhere to put extra keys. Wrap it in <span className="font-mono">data</span> to use the ones below.
            </p>
          )}
          {hasExtras && (
            <span className="px-2 pt-1 text-[11px] text-muted-foreground">
              {underData ? <>Beside <span className="font-mono">data</span>, on this endpoint only</> : 'Beside the Resource fields, on this endpoint only'}
            </span>
          )}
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
            addLabel={underData ? 'Add a key beside data' : 'Add a key beside the Resource fields'}
            showEmptyText={false}
          />
        </div>
      )}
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
