import { useState, useMemo } from 'react'
import { useExecutionStore } from '@/stores/executionStore'
import { useResourceList } from '@/features/resources/queries/useResourceList'
import { useCreateResourceWithFields } from '@/features/resources/queries/useCreateResourceWithFields'
import { inferJsonTypes } from '@/lib/inferJsonTypes'
import { FIELD_TYPE_COLOR } from '@/lib/constants'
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
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

interface ExtractResourceDialogProps {
  open: boolean
  onClose: () => void
  tabId: string
  endpointId: string
  endpointName: string | null
  projectId: string
}

function defaultName(endpointName: string | null): string {
  if (!endpointName) return 'NewResource'
  const base = endpointName
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .trim()
    .replace(/\s+(.)/g, (_, c: string) => (c as string).toUpperCase())
  return base.charAt(0).toUpperCase() + base.slice(1) + 'Resource'
}

export function ExtractResourceDialog({
  open,
  onClose,
  tabId,
  endpointId,
  endpointName,
  projectId,
}: ExtractResourceDialogProps) {
  const response = useExecutionStore((s) => s.tabs[tabId]?.response ?? null)
  const { data: resources = [] } = useResourceList(projectId)
  const { mutate, isPending } = useCreateResourceWithFields(projectId)

  const [name, setName] = useState(() => defaultName(endpointName))
  const [parentId, setParentId] = useState<string>('none')
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const [initialised, setInitialised] = useState(false)

  const { fields, skipped } = useMemo(() => {
    if (!response?.body) return { fields: [], skipped: [] }
    try {
      return inferJsonTypes(JSON.parse(response.body) as unknown)
    } catch {
      return { fields: [], skipped: [] }
    }
  }, [response])

  // Auto-select all fields on first open
  if (open && !initialised && fields.length > 0) {
    setSelectedKeys(new Set(fields.map((f) => f.key)))
    setInitialised(true)
  }

  function handleOpenChange(isOpen: boolean) {
    if (!isOpen) {
      setName(defaultName(endpointName))
      setParentId('none')
      setSelectedKeys(new Set())
      setInitialised(false)
      onClose()
    }
  }

  function toggleKey(key: string) {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }

  function handleCreate() {
    const trimmedName = name.trim()
    if (!trimmedName) return

    const selectedFields = fields
      .filter((f) => selectedKeys.has(f.key))
      .map((f) => ({
        name: f.key,
        type: f.type,
        nullable: f.nullable,
        required: !f.nullable,
      }))

    mutate(
      {
        endpointId,
        resource: {
          name: trimmedName,
          parent_id: parentId === 'none' ? null : parentId,
        },
        fields: selectedFields,
      },
      {
        onSuccess: () => {
          handleOpenChange(false)
        },
      },
    )
  }

  const canCreate = name.trim().length > 0 && selectedKeys.size > 0

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-sm">Extract Response Resource</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-1">
          {skipped.length > 0 && (
            <p className="text-[10px] text-muted-foreground/60">
              Nested objects and arrays are not expanded. Add them manually in the Contract tab.
            </p>
          )}

          {/* Name */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="resource-name" className="text-xs">
              Resource name
            </Label>
            <Input
              id="resource-name"
              className="h-8 text-xs font-mono"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </div>

          {/* Field checklist */}
          {fields.length === 0 && skipped.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No top-level fields detected. Send a request that returns a JSON object.
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                  Fields to include
                </span>
                {fields.length > 0 && (
                  <span className="text-[10px] text-muted-foreground">
                    {selectedKeys.size} of {fields.length} selected
                  </span>
                )}
              </div>
              {fields.length > 0 && (
                <p className="text-[10px] text-muted-foreground/60 -mt-0.5">
                  Uncheck a field to leave it out of the new resource's contract.
                </p>
              )}
              {fields.length > 0 && (
                <div className="flex items-center gap-2 -mt-0.5">
                  <button
                    type="button"
                    className="text-[10px] text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
                    onClick={() => setSelectedKeys(new Set(fields.map((f) => f.key)))}
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    className="text-[10px] text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
                    onClick={() => setSelectedKeys(new Set())}
                  >
                    Select none
                  </button>
                </div>
              )}
              <div className="flex flex-col gap-0.5 max-h-48 overflow-y-auto rounded border border-border/50 p-1.5">
                {fields.map((field) => (
                  <label
                    key={field.key}
                    className="flex items-center gap-2 h-7 px-1 rounded cursor-pointer hover:bg-muted/40 transition-colors"
                  >
                    <Checkbox
                      id={`field-${field.key}`}
                      checked={selectedKeys.has(field.key)}
                      onCheckedChange={() => toggleKey(field.key)}
                      className="h-3.5 w-3.5"
                    />
                    <span className="text-xs font-mono flex-1 truncate">{field.key}</span>
                    <span className={`text-[10px] font-mono shrink-0 ${FIELD_TYPE_COLOR[field.type] ?? 'text-muted-foreground'}`}>
                      {field.type}
                      {field.nullable && <span className="text-muted-foreground ml-0.5">?</span>}
                    </span>
                  </label>
                ))}

                {skipped.map((sk) => (
                  <div
                    key={sk.key}
                    className="flex items-center gap-2 h-7 px-1 opacity-50"
                    title="Nested objects and arrays are not expanded in v1"
                  >
                    <div className="h-3.5 w-3.5 shrink-0" />
                    <span className="text-xs font-mono flex-1 truncate text-muted-foreground">
                      {sk.key}
                    </span>
                    <span className="text-[10px] font-mono text-purple-400 shrink-0">
                      {sk.kind === 'array' ? `[…${sk.arrayLength ?? ''}]` : '{…}'}
                    </span>
                  </div>
                ))}
              </div>
              {skipped.length > 0 && (
                <p className="text-[10px] text-muted-foreground/60 mt-0.5">
                  Nested objects and arrays are not expanded. Add them manually in the Contract tab.
                </p>
              )}
            </div>
          )}

          {/* Parent resource */}
          {resources.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs">Parent resource (optional)</Label>
              <Select value={parentId} onValueChange={(value) => setParentId(value ?? 'none')}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none" className="text-xs">
                    None
                  </SelectItem>
                  {resources.map((r) => (
                    <SelectItem key={r.id} value={r.id} className="text-xs font-mono">
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-3 text-xs"
            onClick={() => handleOpenChange(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-7 px-3 text-xs"
            disabled={!canCreate || isPending}
            onClick={handleCreate}
            aria-label="Create resource"
          >
            {isPending ? 'Creating…' : 'Create'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
