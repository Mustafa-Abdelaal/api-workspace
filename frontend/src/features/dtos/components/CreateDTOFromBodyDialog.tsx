import { useRef, useState } from 'react'
import { FileCode2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useCreateDTOFromBody } from '@/features/dtos/queries/useCreateDTOFromBody'
import { inferFromFormRows } from '@/lib/inferFromFormRows'
import type { FormBodyRow } from '@/types/request'

const TYPE_COLOR: Record<string, string> = {
  string:  'text-blue-600 dark:text-blue-400',
  integer: 'text-orange-700 dark:text-orange-400',
  number:  'text-orange-700 dark:text-orange-400',
  boolean: 'text-yellow-700 dark:text-yellow-400',
  array:   'text-purple-600 dark:text-purple-400',
  object:  'text-purple-600 dark:text-purple-400',
  enum:    'text-green-700 dark:text-green-400',
}

function defaultDescription(endpointName: string | null): string {
  if (!endpointName) return 'NewDTO'
  const base = endpointName
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .trim()
    .replace(/\s+(.)/g, (_, c: string) => (c as string).toUpperCase())
  return base.charAt(0).toUpperCase() + base.slice(1) + 'DTO'
}

interface CreateDTOFromBodyDialogProps {
  open: boolean
  onClose: () => void
  endpointId: string
  endpointName: string | null
  projectId: string
  rows: FormBodyRow[]
  onSuccess: () => void
}

export function CreateDTOFromBodyDialog({
  open,
  onClose,
  endpointId,
  endpointName,
  projectId,
  rows,
  onSuccess,
}: CreateDTOFromBodyDialogProps) {
  const [description, setDescription] = useState(() => defaultDescription(endpointName))
  const nameInputRef = useRef<HTMLInputElement>(null)
  const { mutate, isPending } = useCreateDTOFromBody(endpointId, projectId)

  const fields = inferFromFormRows(rows)

  function handleCreate() {
    mutate(
      { description: description.trim() || null, fields },
      {
        onSuccess: () => {
          onSuccess()
          onClose()
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent className="max-w-md" initialFocus={nameInputRef}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            <FileCode2 size={14} className="text-muted-foreground" />
            Create Request Schema
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-1">
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Schema name</Label>
            <Input
              value={description}
              ref={nameInputRef}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. LoginDTO"
              className="h-8 text-sm font-mono"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
              Fields to create · {fields.length}
            </p>
            {fields.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No typed rows detected.</p>
            ) : (
              <div className="flex flex-col gap-0.5 max-h-48 overflow-y-auto rounded border border-border p-2 bg-muted/20">
                {fields.map((f) => (
                  <div key={f.name} className="flex items-center gap-2 h-6">
                    <span className="font-mono text-xs text-foreground">{f.name}</span>
                    <span className={`font-mono text-[10px] ${TYPE_COLOR[f.type] ?? 'text-muted-foreground'}`}>
                      {f.type}
                    </span>
                    {f.nullable && (
                      <span className="text-[10px] text-muted-foreground">nullable</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={handleCreate}
            disabled={isPending || fields.length === 0}
          >
            {isPending ? 'Creating…' : 'Create'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
