import { BinaryFileField, MultipartRowsEditor } from '@/features/request/components/MultipartBodyEditor'
import { binaryRowOf, newMultipartRow } from '@/lib/multipartBody'
import type { StepDraft } from '@/lib/stepDraft'
import type { VariableSuggestion } from '@/hooks/useAllVariableSuggestions'
import type { MultipartRow } from '@/types/request'

/** A step's Form-data or Binary body: the endpoint tab's editors, writing into the step's draft. */
export function StepFileBody({ step, onUpdate, suggestions, disabled }: {
  step: Pick<StepDraft, 'bodyMode' | 'multipartRows' | 'headers'>
  onUpdate: (patch: Partial<StepDraft>) => void
  suggestions: VariableSuggestion[]
  disabled: boolean
}) {
  const rows = step.multipartRows
  const update = (rowId: string, patch: Partial<MultipartRow>) =>
    onUpdate({ multipartRows: rows.map((row) => (row.id === rowId ? { ...row, ...patch } : row)) })
  const binary = binaryRowOf(rows)

  return (
    <fieldset disabled={disabled} className="min-w-0">
      {step.bodyMode === 'multipart' ? (
        <MultipartRowsEditor
          rows={rows}
          suggestions={suggestions}
          onAdd={(kind) => onUpdate({ multipartRows: [...rows, newMultipartRow(kind)] })}
          onUpdate={update}
          onRemove={(rowId) => onUpdate({ multipartRows: rows.filter((row) => row.id !== rowId) })}
        />
      ) : (
        binary && (
          <BinaryFileField
            row={binary}
            requestHeaders={step.headers.filter((h) => h.key.trim())}
            onUpdate={(patch) => update(binary.id, patch)}
          />
        )
      )}
    </fieldset>
  )
}
