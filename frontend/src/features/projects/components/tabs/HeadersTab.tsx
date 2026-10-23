import { useState } from 'react'
import { toast } from 'sonner'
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
import type { Project, ProjectDefaultHeader } from '@/types/project'
import { canEditProject } from '@/lib/permissions'
import { toastSaveError } from '@/lib/toastError'
import { Button } from '@/components/ui/button'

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
    // An emptied key isn't sent; show the saved row again rather than edits the server never got.
    if (!key.trim()) {
      setKey(header.key)
      setValue(header.value)
      return
    }
    // Saved on blur with no Save button, so confirm it (UX-settings-save-feedback).
    updateHeader.mutate(
      { id: header.id, payload: { key: key.trim(), value } },
      {
        onSuccess: () => toast.success(`Header "${key.trim()}" saved`),
        onError: (error) => {
          // The server kept the old row, so the fields show it again.
          setKey(header.key)
          setValue(header.value)
          toastSaveError(error, 'Header')
        },
      },
    )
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
    // The server requires a value too.
    if (!trimmedKey || !value.trim()) return
    createHeader.mutate(
      { key: trimmedKey, value, order: nextOrder },
      {
        onSuccess: () => {
          setKey('')
          setValue('')
          toast.success(`Header "${trimmedKey}" added`)
        },
        onError: (error) => toastSaveError(error, 'Header'),
      },
    )
  }

  return (
    <div className="flex flex-col gap-1.5 mt-1">
      <div className="grid grid-cols-[1fr_2fr_auto] gap-2 items-center">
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
        {/* Keeps the inputs aligned with the delete column of the rows above. */}
        <span className="w-6" aria-hidden />
      </div>
      {/* A labelled button, not a bare "+": testers couldn't tell it saves the row. */}
      <div>
        <Button
          variant="outline"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={handleAdd}
          disabled={createHeader.isPending || !key.trim() || !value.trim()}
        >
          <Plus size={12} />
          Add header
        </Button>
      </div>
    </div>
  )
}

interface HeadersTabProps {
  project: Project
}

export function HeadersTab({ project }: HeadersTabProps) {
  const canEdit = canEditProject(project)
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
