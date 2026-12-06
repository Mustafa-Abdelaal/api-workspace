import { useRef, useState } from 'react'
import { FileCode2, MoreHorizontal, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useFocusOnClose } from '@/hooks/useFocusOnClose'
import { ContractSectionHeader } from './ContractSectionHeader'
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
import { FieldTable } from '@/features/fields/components/FieldTable'
import { useDTOQuery } from '@/features/dtos/queries/useDTOQuery'
import { useCreateDTO, useUpdateDTO, useDeleteDTO } from '@/features/dtos/queries/useDTOMutations'
import { GenerateDTODialog } from './GenerateDTODialog'
import { useUIStore } from '@/lib/store'
import {
  useFieldListForDTO,
  fieldListForDTOQueryKey,
} from '@/features/fields/queries/useFieldList'
import {
  useCreateBatchFieldsForDTO,
  useUpdateField,
  useDeleteField,
} from '@/features/fields/queries/useFieldMutations'
import type { DTOConsumerEndpoint } from '@/types/dto'
import type { FieldComparison } from '@/lib/sourceFieldDiff'

/** Methods whose requests don't carry a body. A schema for one is possible but rare, so its absence
 *  is stated instead of drawn as a to-do with a button that can never run. */
const BODYLESS_METHODS = new Set(['GET', 'HEAD', 'DELETE'])

const REQUEST_INFO = 'What your API expects in the request body. Postboy checks a request against it before sending, so a bad request is caught on your side.'

interface DTOManagerProps {
  endpointId: string
  tabId: string
  canEdit: boolean
  /** Suppresses this component's own empty state — used when ContractView already
   *  shows a combined guided empty state covering both DTO and Resource. */
  hideEmptyState?: boolean
  /** Request fields as each Source Sync environment has them (ADR 031 §7). */
  environments?: FieldComparison | null
  /** The endpoint's HTTP method — decides how the empty state reads. */
  method?: string
}

export function DTOManager({ endpointId, tabId, canEdit, hideEmptyState, environments, method }: DTOManagerProps) {
  const { data: dto, isLoading } = useDTOQuery(endpointId)
  const body = useUIStore((s) => s.requestDrafts[tabId]?.body ?? '')

  const createDTO = useCreateDTO(endpointId)
  const [generateOpen, setGenerateOpen] = useState(false)

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-7 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    )
  }

  if (!dto) {
    if (hideEmptyState) return null

    const bodyless = !!method && BODYLESS_METHODS.has(method.toUpperCase()) && !body.trim()

    if (!canEdit) {
      return (
        <section aria-labelledby="contract-request-heading" className="flex flex-col gap-1">
          <ContractSectionHeader id="contract-request-heading" title="Request body" info={REQUEST_INFO} />
          <p className="text-xs text-muted-foreground">
            {bodyless ? `${method} requests usually don’t carry a body.` : 'No request schema defined yet.'}
          </p>
        </section>
      )
    }

    if (bodyless) {
      return (
        <section aria-labelledby="contract-request-heading" className="flex flex-col gap-1">
          <ContractSectionHeader id="contract-request-heading" title="Request body" info={REQUEST_INFO} />
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-xs text-muted-foreground">
              {method} requests usually don’t carry a body, so there’s no request schema to define.
            </p>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => createDTO.mutate({})}
              disabled={createDTO.isPending}
            >
              {createDTO.isPending ? 'Creating…' : 'Add one anyway'}
            </Button>
          </div>
          {createDTO.isError && (
            <p className="text-xs text-destructive" role="alert">Couldn’t create the schema. Check your connection and try again.</p>
          )}
        </section>
      )
    }

    return (
      <section aria-labelledby="contract-request-heading" className="flex flex-col items-start gap-2">
        <ContractSectionHeader id="contract-request-heading" title="Request body" info={REQUEST_INFO} />
        <p className="text-xs text-muted-foreground">No request schema yet. Generate one from the body you send, or start with an empty one.</p>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            className="h-7 px-3 text-xs"
            onClick={() => setGenerateOpen(true)}
            disabled={!body.trim()}
          >
            <FileCode2 size={12} />
            Generate from body
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-3 text-xs text-muted-foreground"
            onClick={() => createDTO.mutate({})}
            disabled={createDTO.isPending}
          >
            {createDTO.isPending ? 'Creating…' : 'Start blank'}
          </Button>
        </div>
        {!body.trim() && (
          <p className="text-[11px] text-muted-foreground">
            Add a request body in the Run tab to generate from it.
          </p>
        )}
        {createDTO.isError && (
          <p className="text-xs text-destructive" role="alert">Couldn’t create the schema. Check your connection and try again.</p>
        )}

        <GenerateDTODialog
          open={generateOpen}
          onClose={() => setGenerateOpen(false)}
          endpointId={endpointId}
          bodySource={body}
        />
      </section>
    )
  }

  // DTO exists — render the full editor
  return (
    <DTOEditor
      endpointId={endpointId}
      dtoId={dto.id}
      description={dto.description}
      bodySource={body}
      canEdit={canEdit}
      usedByCount={dto.used_by_count}
      usedBy={dto.used_by}
      environments={environments}
    />
  )
}

// ── DTOEditor ─────────────────────────────────────────────────────────────────
// Extracted so it only mounts after we know the DTO exists, keeping hook calls stable.

interface DTOEditorProps {
  endpointId: string
  dtoId: string
  description: string | null
  bodySource: string
  canEdit: boolean
  usedByCount: number | null
  usedBy: DTOConsumerEndpoint[] | null
  environments?: FieldComparison | null
}

function DTOEditor({ endpointId, dtoId, description, bodySource, canEdit, usedByCount, usedBy, environments }: DTOEditorProps) {
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [generateOpen, setGenerateOpen] = useState(false)
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null)

  const isShared = (usedByCount ?? 0) > 1
  function confirmIfShared(action: () => void) {
    if (isShared) {
      setPendingAction(() => action)
    } else {
      action()
    }
  }

  const updateDTO = useUpdateDTO(endpointId, dtoId)
  const deleteDTO = useDeleteDTO(endpointId, dtoId)

  const { data: fields, isLoading: fieldsLoading } = useFieldListForDTO(dtoId)
  const invalidateKey = fieldListForDTOQueryKey(dtoId)
  const createBatchFields = useCreateBatchFieldsForDTO(dtoId)
  const updateField = useUpdateField(invalidateKey)
  const deleteField = useDeleteField(invalidateKey)

  const hasNoFields = !fieldsLoading && (!fields || fields.length === 0)
  const requiredCount = fields?.filter((f) => f.required).length ?? 0

  return (
    <>
    <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete schema</AlertDialogTitle>
          <AlertDialogDescription>
            This will permanently delete the request schema and all its fields. This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setDeleteDialogOpen(false)}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={() => deleteDTO.mutate()}
            disabled={deleteDTO.isPending}
          >
            {deleteDTO.isPending ? 'Deleting…' : 'Delete'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <AlertDialog open={pendingAction !== null} onOpenChange={(open) => { if (!open) setPendingAction(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>This schema is used elsewhere</AlertDialogTitle>
          <AlertDialogDescription>
            This request schema is used by {usedByCount} endpoints. Saving this change will affect all of
            them:
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="flex flex-col gap-1 max-h-40 overflow-y-auto text-xs text-muted-foreground font-mono">
          {(usedBy ?? []).map((e) => (
            <li key={e.id}>
              {e.method} {e.path}
              {e.name ? ` — ${e.name}` : ''}
            </li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setPendingAction(null)}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              pendingAction?.()
              setPendingAction(null)
            }}
          >
            Save anyway
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <section aria-labelledby="contract-request-heading" className="flex flex-col gap-2">
      <ContractSectionHeader
        id="contract-request-heading"
        title="Request body"
        info={REQUEST_INFO}
        meta={
          !fieldsLoading && (
            <span className="text-xs text-muted-foreground">
              {hasNoFields
                ? 'No fields yet'
                : `${fields!.length} field${fields!.length === 1 ? '' : 's'} · ${requiredCount === fields!.length ? 'all required' : `${requiredCount} required`}`}
            </span>
          )
        }
      >
        {canEdit && hasNoFields && bodySource.trim() && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => setGenerateOpen(true)}
          >
            <FileCode2 size={12} />
            Generate from body
          </Button>
        )}
        {canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger
              className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60"
              aria-label="Request body actions"
            >
              <MoreHorizontal size={14} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[160px]">
              <DropdownMenuItem
                onClick={() => setDeleteDialogOpen(true)}
                className="text-xs gap-2 text-destructive"
              >
                <Trash2 size={12} />
                Delete schema
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </ContractSectionHeader>

      <InlineDescription
        value={description}
        canEdit={canEdit}
        isPending={updateDTO.isPending}
        onSave={(next) => confirmIfShared(() => updateDTO.mutate({ description: next }))}
      />

      <FieldTable
        fields={fields}
        isLoading={fieldsLoading}
        canEdit={canEdit}
        onCreateBatch={(payloads) => confirmIfShared(() => createBatchFields.mutate(payloads))}
        onUpdate={(id, payload) => confirmIfShared(() => updateField.mutate({ id, payload }))}
        onDelete={(id, onSuccess) => confirmIfShared(() => deleteField.mutate(id, { onSuccess }))}
        isCreating={createBatchFields.isPending}
        isPending={updateField.isPending || deleteField.isPending}
        environments={environments}
        side="request"
        label="Request body fields"
      />
    </section>

    <GenerateDTODialog
      open={generateOpen}
      onClose={() => setGenerateOpen(false)}
      endpointId={endpointId}
      existingDtoId={dtoId}
      bodySource={bodySource}
    />
    </>
  )
}

// ── InlineDescription ─────────────────────────────────────────────────────────

interface InlineDescriptionProps {
  value: string | null
  canEdit: boolean
  isPending: boolean
  onSave: (next: string | null) => void
}

/** The schema's description as text that turns into an input on click — Enter or blur saves,
 *  Escape cancels. Replaces an always-visible input with its own always-visible primary Save. */
function InlineDescription({ value, canEdit, isPending, onSave }: InlineDescriptionProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const buttonRef = useRef<HTMLButtonElement>(null)
  useFocusOnClose(editing, buttonRef)

  if (!canEdit) {
    return value ? <p className="text-xs text-muted-foreground">{value}</p> : null
  }

  function commit() {
    const next = draft.trim()
    setEditing(false)
    if (next !== (value ?? '')) onSave(next || null)
  }

  if (editing) {
    return (
      <Input
        autoFocus
        className="h-7 text-xs max-w-xl"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setEditing(false)
        }}
        placeholder="Describe the request payload…"
        aria-label="Request body description"
        disabled={isPending}
      />
    )
  }

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={() => {
        setDraft(value ?? '')
        setEditing(true)
      }}
      className="self-start max-w-xl -ml-1.5 px-1.5 min-h-6 rounded-md text-left text-xs text-muted-foreground hover:bg-muted/50 hover:text-foreground truncate"
      aria-label={value ? `Edit description: ${value}` : 'Add a description'}
      title={value ?? undefined}
    >
      {value || 'Add a description'}
    </button>
  )
}
