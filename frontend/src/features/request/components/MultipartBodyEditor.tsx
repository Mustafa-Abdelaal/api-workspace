import { useRef } from 'react'
import { FileUp, Info, Plus, X } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { playRowAdd, playRowRemove, playTick } from '@/lib/sakuga/playRow'
import { VariableInput } from '@/features/request/components/VariableInput'
import { useAllVariableSuggestions, type VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import { formatFileSize, setPickedFile, usePickedFile } from '@/lib/multipartFiles'
import { binaryContentType } from '@/lib/multipartBody'
import type { MultipartRow } from '@/types/request'

const EMPTY_ROWS: MultipartRow[] = []

interface MultipartBodyEditorProps {
  tabId: string
  projectId?: string
}

/** The picker of one File row: the chosen file's name and size, or "Choose the file again" when the row
 * still names a file saved earlier (the file itself is picked per send and never kept). */
function FilePicker({ row, inputLabel, onPicked }: { row: MultipartRow; inputLabel: string; onPicked: (file: File) => void }) {
  const file = usePickedFile(row.id)
  const input = useRef<HTMLInputElement>(null)
  const label = file ? 'Change file' : row.fileName ? 'Choose the file again' : 'Choose file'
  return (
    <div className="flex items-center gap-2 min-w-0">
      <input
        ref={input}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-label={inputLabel}
        onChange={(e) => {
          const picked = e.target.files?.[0]
          if (picked) onPicked(picked)
          e.target.value = ''
        }}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        className={cn(
          'flex items-center gap-1 h-7 shrink-0 px-2 text-xs border rounded transition-colors hover:text-foreground',
          !file && row.fileName ? 'border-amber-700 text-amber-700 dark:border-amber-400 dark:text-amber-400' : 'border-border text-muted-foreground',
        )}
      >
        <FileUp size={11} aria-hidden="true" />
        {label}
      </button>
      <span className="truncate text-xs text-muted-foreground" title={file?.name ?? row.fileName}>
        {file ? `${file.name} · ${formatFileSize(file.size)}` : row.fileName || 'No file chosen'}
      </span>
    </div>
  )
}

const BINARY_CONTENT_TYPE_HINT = 'Content-Type from the file; a request header overrides it. Picked per send, never saved.'

/**
 * Body editor for the Binary body: one file sent as the whole body, picked per send like a File row.
 * The chip beside the picker is the Content-Type the send will carry; `requestHeaders` are the request's
 * own enabled headers.
 */
export function BinaryBodyEditor({ tabId, requestHeaders }: { tabId: string; requestHeaders: Array<{ key: string; value: string }> }) {
  const row = useUIStore((s) => s.multipartRows[tabId]?.find((r) => r.kind === 'binary'))
  const updateMultipartRow = useUIStore((s) => s.updateMultipartRow)
  if (!row) return null
  return <BinaryFileField row={row} requestHeaders={requestHeaders} onUpdate={(patch) => updateMultipartRow(tabId, row.id, patch)} />
}

/** The Binary body's picker on its row, wherever the row is kept (an endpoint tab, a Workflow step). */
export function BinaryFileField({ row, requestHeaders, onUpdate }: {
  row: MultipartRow
  requestHeaders: Array<{ key: string; value: string }>
  onUpdate: (patch: Partial<MultipartRow>) => void
}) {
  const file = usePickedFile(row.id)
  const contentType = binaryContentType(file, requestHeaders)
  return (
    <div className="flex items-center gap-2 px-2 py-2 min-w-0">
      <FilePicker
        row={row}
        inputLabel="Body file"
        onPicked={(picked) => {
          setPickedFile(row.id, picked)
          onUpdate({ fileName: picked.name, fileSize: picked.size })
        }}
      />
      {contentType && (
        <Tooltip>
          <TooltipTrigger
            className="max-w-64 shrink-0 truncate rounded-sm bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Content-Type ${contentType}. ${BINARY_CONTENT_TYPE_HINT}`}
          >
            {contentType}
          </TooltipTrigger>
          <TooltipContent side="bottom" align="start">{BINARY_CONTENT_TYPE_HINT}</TooltipContent>
        </Tooltip>
      )}
    </div>
  )
}

/**
 * Body editor for `multipart/form-data` (Postman's form-data): key rows that are Text or a File. The
 * file is picked per send and never stored: a saved request keeps the field's name and the file's name
 * only, and after a reload the row asks to choose the file again. Send builds the multipart body with
 * its boundary itself.
 */
export function MultipartBodyEditor({ tabId, projectId }: MultipartBodyEditorProps) {
  const allRows = useUIStore((s) => s.multipartRows[tabId] ?? EMPTY_ROWS)
  const addMultipartRow = useUIStore((s) => s.addMultipartRow)
  const updateMultipartRow = useUIStore((s) => s.updateMultipartRow)
  const removeMultipartRow = useUIStore((s) => s.removeMultipartRow)
  const variableSuggestions = useAllVariableSuggestions(projectId)

  return (
    <MultipartRowsEditor
      rows={allRows}
      suggestions={variableSuggestions}
      onAdd={(kind) => addMultipartRow(tabId, kind)}
      onUpdate={(rowId, patch) => updateMultipartRow(tabId, rowId, patch)}
      onRemove={(rowId) => removeMultipartRow(tabId, rowId)}
    />
  )
}

/** The Form-data rows themselves, wherever they are kept (an endpoint tab, a Workflow step). A Binary
 * row among `rows` is not shown. */
export function MultipartRowsEditor({ rows: allRows, suggestions, onAdd, onUpdate, onRemove }: {
  rows: MultipartRow[]
  suggestions: VariableSuggestion[]
  onAdd: (kind: 'text' | 'file') => void
  onUpdate: (rowId: string, patch: Partial<MultipartRow>) => void
  onRemove: (rowId: string) => void
}) {
  const rows = allRows.filter((r) => r.kind !== 'binary')

  function changeKind(row: MultipartRow, kind: 'text' | 'file') {
    if (row.kind === kind) return
    setPickedFile(row.id, null)
    onUpdate(row.id, { kind, value: '', fileName: undefined, fileSize: undefined })
  }

  return (
    <div className="flex flex-col gap-0" data-kv-editor>
      <div className="grid grid-cols-[20px_1fr_84px_2fr_auto] items-center gap-1 px-2 pt-2 pb-1">
        <span />
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Key</span>
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Type</span>
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Value</span>
        <span />
      </div>

      {rows.map((row) => (
        <div
          key={row.id}
          data-kv-row
          className={cn('grid grid-cols-[20px_1fr_84px_2fr_auto] items-center gap-1 px-2 py-0.5', !row.enabled && 'opacity-50')}
        >
          <input
            type="checkbox"
            checked={row.enabled}
            onChange={(e) => {
              playTick(e.currentTarget, e.target.checked)
              onUpdate(row.id, { enabled: e.target.checked })
            }}
            className="h-3.5 w-3.5 rounded border-border accent-foreground cursor-pointer"
            aria-label={`Enable row ${row.key || 'unnamed'}`}
          />
          <VariableInput
            value={row.key}
            onChange={(value) => onUpdate(row.id, { key: value })}
            suggestions={suggestions}
            placeholder="key"
            className="h-7 min-w-0 rounded bg-muted/30 border-border px-2 focus-visible:ring-1 focus-visible:ring-ring"
            aria-label="Row key"
            chips
          />
          <div role="group" aria-label={`Type of ${row.key || 'unnamed'}`} className="flex items-center">
            {(['text', 'file'] as const).map((kind, i) => (
              <button
                key={kind}
                type="button"
                aria-pressed={row.kind === kind}
                onClick={() => changeKind(row, kind)}
                className={cn(
                  'h-7 px-2 text-xs border border-border transition-colors',
                  i === 0 ? 'rounded-l' : 'rounded-r border-l-0',
                  row.kind === kind ? 'bg-muted/60 text-foreground' : 'bg-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {kind === 'text' ? 'Text' : 'File'}
              </button>
            ))}
          </div>
          {row.kind === 'file' ? (
            <FilePicker
              row={row}
              inputLabel={`File for ${row.key || 'unnamed'}`}
              onPicked={(file) => {
                setPickedFile(row.id, file)
                onUpdate(row.id, { fileName: file.name, fileSize: file.size })
              }}
            />
          ) : (
            <VariableInput
              value={row.value}
              onChange={(value) => onUpdate(row.id, { value })}
              suggestions={suggestions}
              placeholder="value"
              className="h-7 min-w-0 rounded bg-muted/30 border-border px-2 focus-visible:ring-1 focus-visible:ring-ring"
              aria-label="Row value"
              chips
            />
          )}
          <button
            type="button"
            onClick={(e) => {
              playRowRemove(e.currentTarget)
              setPickedFile(row.id, null)
              onRemove(row.id)
            }}
            className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded"
            aria-label={`Remove row ${row.key || 'unnamed'}`}
          >
            <X size={12} />
          </button>
        </div>
      ))}

      <div className="flex items-center gap-2 px-2 py-2">
        <button
          type="button"
          onClick={(e) => {
            onAdd('text')
            playRowAdd(e.currentTarget)
          }}
          className="flex items-center gap-1 h-7 px-3 text-xs text-muted-foreground hover:text-foreground border border-border rounded transition-colors"
        >
          <Plus size={11} />
          Add text
        </button>
        <button
          type="button"
          onClick={(e) => {
            onAdd('file')
            playRowAdd(e.currentTarget)
          }}
          className="flex items-center gap-1 h-7 px-3 text-xs text-muted-foreground hover:text-foreground border border-border rounded transition-colors"
        >
          <FileUp size={11} />
          Add file
        </button>
        <Tooltip>
          <TooltipTrigger
            className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Files are picked per send and never saved"
          >
            <Info size={12} aria-hidden />
          </TooltipTrigger>
          <TooltipContent side="bottom" align="start">Files are picked per send and never saved</TooltipContent>
        </Tooltip>
      </div>
    </div>
  )
}
