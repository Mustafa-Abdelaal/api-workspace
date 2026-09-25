import { useMemo, useRef, useState } from 'react'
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
import { inferJsonTypes } from '@/lib/inferJsonTypes'
import { FIELD_TYPE_COLOR } from '@/lib/constants'
import { useCreateDTOWithFields } from '@/features/dtos/queries/useDTOMutations'
import { useCreateFieldForDTO } from '@/features/fields/queries/useFieldMutations'
import type { CreateFieldPayload } from '@/types/field'

interface GenerateDTODialogProps {
  open: boolean
  onClose: () => void
  endpointId: string
  /** Existing DTO id — when present, inferred fields are appended instead of creating a new DTO. */
  existingDtoId?: string
  /** Raw request body text to infer fields from (JSON object expected). */
  bodySource: string
}

/**
 * "Generate from body" — the request-side mirror of ExtractResourceDialog.
 * Infers a request schema (DTO + fields) from the current request body payload
 * in one action, so a Postman user never hand-types a schema.
 */
export function GenerateDTODialog({
  open,
  onClose,
  endpointId,
  existingDtoId,
  bodySource,
}: GenerateDTODialogProps) {
  const createDTOWithFields = useCreateDTOWithFields(endpointId)
  const createField = useCreateFieldForDTO(existingDtoId ?? '')

  const [description, setDescription] = useState('')
  const descriptionInputRef = useRef<HTMLInputElement>(null)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const [initialised, setInitialised] = useState(false)

  const { fields, skipped, parseError } = useMemo(() => {
    if (!bodySource.trim()) return { fields: [], skipped: [], parseError: false }
    try {
      const { fields, skipped } = inferJsonTypes(JSON.parse(bodySource) as unknown)
      return { fields, skipped, parseError: false }
    } catch {
      return { fields: [], skipped: [], parseError: true }
    }
  }, [bodySource])

  // Auto-select all fields on first open
  if (open && !initialised && fields.length > 0) {
    setSelectedKeys(new Set(fields.map((f) => f.key)))
    setInitialised(true)
  }

  function handleOpenChange(isOpen: boolean) {
    if (!isOpen) {
      setDescription('')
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

  function handleGenerate() {
    const selectedFields: CreateFieldPayload[] = fields
      .filter((f) => selectedKeys.has(f.key))
      .map((f) => ({
        name: f.key,
        type: f.type,
        nullable: f.nullable,
        required: !f.nullable,
      }))

    if (existingDtoId) {
      Promise.all(selectedFields.map((field) => createField.mutateAsync(field)))
        .then(() => handleOpenChange(false))
        .catch(() => {
          // individual mutation errors are already toasted by useCreateFieldForDTO
        })
      return
    }

    createDTOWithFields.mutate(
      { description: description.trim() || null, fields: selectedFields },
      { onSuccess: () => handleOpenChange(false) },
    )
  }

  const isPending = createDTOWithFields.isPending || createField.isPending
  const canGenerate = selectedKeys.size > 0 && !isPending

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md" initialFocus={descriptionInputRef}>
        <DialogHeader>
          <DialogTitle className="text-sm">Generate Request Schema from Body</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-1">
          {skipped.length > 0 && (
            <p className="text-[10px] text-muted-foreground">
              Nested objects and arrays are not expanded. Add them manually in the Contract tab.
            </p>
          )}

          {!existingDtoId && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="dto-gen-description" className="text-xs">
                Description (optional)
              </Label>
              <Input
                id="dto-gen-description"
                ref={descriptionInputRef}
                className="h-8 text-xs"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the request payload…"
              />
            </div>
          )}

          {parseError && (
            <p className="text-xs text-amber-700 dark:text-amber-400" role="alert">
              The request body isn't valid JSON — fix it in the Body tab, then try again.
            </p>
          )}

          {!parseError && fields.length === 0 && skipped.length === 0 && (
            <p className="text-xs text-muted-foreground">
              No top-level fields detected. Fill in the request body first.
            </p>
          )}

          {!parseError && (fields.length > 0 || skipped.length > 0) && (
            <div className="flex flex-col gap-1">
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium">
                Fields
              </span>
              <div className="flex flex-col gap-0.5 max-h-48 overflow-y-auto rounded border border-border/50 p-1.5">
                {fields.map((field) => (
                  <label
                    key={field.key}
                    className="flex items-center gap-2 h-7 px-1 rounded cursor-pointer hover:bg-muted/40 transition-colors"
                  >
                    <Checkbox
                      id={`dto-field-${field.key}`}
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
                    <span className="text-[10px] font-mono text-purple-700 dark:text-purple-400 shrink-0">
                      {sk.kind === 'array' ? `[…${sk.arrayLength ?? ''}]` : '{…}'}
                    </span>
                  </div>
                ))}
              </div>
              {skipped.length > 0 && (
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  Nested objects and arrays are not expanded. Add them manually in the Contract tab.
                </p>
              )}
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
            disabled={!canGenerate}
            onClick={handleGenerate}
            aria-label="Generate schema"
          >
            {isPending ? 'Generating…' : 'Generate Schema'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
