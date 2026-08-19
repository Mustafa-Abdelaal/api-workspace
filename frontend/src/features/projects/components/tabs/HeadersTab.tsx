import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { RestrictedAccessNotice } from '@/components/RestrictedAccessNotice'
import { VariableInput } from '@/features/request/components/VariableInput'
import { useAllVariableSuggestions, type VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import { useProjectDefaultHeaders } from '@/features/projects/queries/useProjectDefaultHeaders'
import {
  useCreateProjectDefaultHeader,
  useUpdateProjectDefaultHeader,
  useDeleteProjectDefaultHeader,
} from '@/features/projects/queries/useProjectDefaultHeaderMutations'
import type { Project, ProjectDefaultHeader, ProjectRole } from '@/types/project'

const CAN_EDIT: ProjectRole[] = ['owner', 'backend']

interface HeaderRowProps {
  header: ProjectDefaultHeader
  projectId: string
  canEdit: boolean
  suggestions: VariableSuggestion[]
}

function HeaderRow({ header, projectId, canEdit, suggestions }: HeaderRowProps) {
  const [key, setKey] = useState(header.key)
  const [value, setValue] = useState(header.value)
  const updateHeader = useUpdateProjectDefaultHeader(projectId)
  const deleteHeader = useDeleteProjectDefaultHeader(projectId)

  function handleBlur() {
    if (key.trim() === header.key && value === header.value) return
    if (!key.trim()) return
    updateHeader.mutate({ id: header.id, payload: { key: key.trim(), value } })
  }

  if (!canEdit) {
    return (
      <div className="grid grid-cols-[1fr_2fr] gap-2 items-center py-1">
        <span className="text-xs font-mono text-muted-foreground truncate">{header.key}</span>
        <span className="text-xs font-mono text-muted-foreground truncate">{header.value}</span>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-[1fr_2fr_auto] gap-2 items-center">
      <VariableInput
        className="h-7 text-xs font-mono"
        value={key}
        onChange={setKey}
        onBlur={handleBlur}
        suggestions={suggestions}
        placeholder="Key"
        aria-label="Header key"
      />
      <VariableInput
        className="h-7 text-xs font-mono"
        value={value}
        onChange={setValue}
        onBlur={handleBlur}
        suggestions={suggestions}
        placeholder="Value"
        aria-label="Header value"
      />
      <button
        className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-destructive rounded-sm"
        onClick={() => deleteHeader.mutate(header.id)}
        disabled={deleteHeader.isPending}
        aria-label={`Delete header ${header.key}`}
      >
        <Trash2 size={12} />
      </button>
    </div>
  )
}

interface AddHeaderRowProps {
  projectId: string
  nextOrder: number
  suggestions: VariableSuggestion[]
}

function AddHeaderRow({ projectId, nextOrder, suggestions }: AddHeaderRowProps) {
  const [key, setKey] = useState('')
  const [value, setValue] = useState('')
  const createHeader = useCreateProjectDefaultHeader(projectId)

  function handleAdd() {
    const trimmedKey = key.trim()
    if (!trimmedKey) return
    createHeader.mutate(
      { key: trimmedKey, value, order: nextOrder },
      { onSuccess: () => { setKey(''); setValue('') } },
    )
  }

  return (
    <div className="grid grid-cols-[1fr_2fr_auto] gap-2 items-center mt-1">
      <VariableInput
        className="h-7 text-xs font-mono"
        value={key}
        onChange={setKey}
        suggestions={suggestions}
        placeholder="Key"
        aria-label="New header key"
      />
      <VariableInput
        className="h-7 text-xs font-mono"
        value={value}
        onChange={setValue}
        onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
        suggestions={suggestions}
        placeholder="Value"
        aria-label="New header value"
      />
      <button
        className="w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-sm"
        onClick={handleAdd}
        disabled={createHeader.isPending || !key.trim()}
        aria-label="Add header"
      >
        <Plus size={12} />
      </button>
    </div>
  )
}

interface HeadersTabProps {
  project: Project
}

export function HeadersTab({ project }: HeadersTabProps) {
  const canEdit = project.my_role !== null && CAN_EDIT.includes(project.my_role)
  const { data: headers, isLoading } = useProjectDefaultHeaders(project.id)
  const suggestions = useAllVariableSuggestions()

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-full" />
        <Skeleton className="h-7 w-full" />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-1">
      {!canEdit && <RestrictedAccessNotice resource="default headers" />}
      <div className="grid grid-cols-[1fr_2fr_auto] gap-2 mb-1">
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Key</span>
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Value</span>
        <span />
      </div>
      {(headers ?? []).map((h) => (
        <HeaderRow key={h.id} header={h} projectId={project.id} canEdit={canEdit} suggestions={suggestions} />
      ))}
      {canEdit && (
        <AddHeaderRow projectId={project.id} nextOrder={(headers?.length ?? 0)} suggestions={suggestions} />
      )}
    </div>
  )
}
