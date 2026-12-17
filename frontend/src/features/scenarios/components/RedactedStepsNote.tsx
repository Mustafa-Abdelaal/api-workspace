import type { Ref } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { RedactedStepField } from '@/lib/redactedPlaceholderFields'

interface RedactedStepsNoteProps {
  fields: RedactedStepField[]
  /** Opens the Edit view, where the step's fields are filled in. */
  onOpenEdit: () => void
  onRunAnyway: () => void
  rootRef?: Ref<HTMLDivElement>
}

const EXPLANATION =
  'History and Examples keep [redacted] in place of a password or token. Type the real value in the step, or run it as it is.'

/**
 * The Run view's pause before a Workflow run whose steps still hold `[redacted]`, the placeholder a
 * shared copy keeps in place of a password or token (UX-workflow-redacted-placeholder). Names each
 * step's field and opens Edit; **Run anyway** sends it as it is, like **Send anyway** in a request.
 */
export function RedactedStepsNote({ fields, onOpenEdit, onRunAnyway, rootRef }: RedactedStepsNoteProps) {
  return (
    <div
      ref={rootRef}
      role="alert"
      title={EXPLANATION}
      className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-sm border border-amber-600/40 bg-amber-600/10 px-3 py-1.5 dark:border-amber-400/40 dark:bg-amber-400/10"
    >
      <AlertTriangle size={14} className="shrink-0 text-amber-800 dark:text-amber-400" aria-hidden="true" />
      <p className="flex-1 basis-48 min-w-0 break-words text-xs text-amber-800 dark:text-amber-400">
        Not sent:{' '}
        {fields.map((field, i) => (
          <span key={`${field.stepId}:${field.location}:${field.name}`}>
            {i > 0 && ', '}
            <button
              type="button"
              className="font-mono underline decoration-dotted underline-offset-2 hover:decoration-solid"
              onClick={onOpenEdit}
              title={`Open Edit to fill in ${field.name} of step ${field.stepNumber} (${field.stepLabel})`}
            >
              {field.stepNumber}. {field.name}
            </button>
          </span>
        ))}{' '}
        still <span className="font-mono">[redacted]</span>
        <span className="sr-only">. {EXPLANATION}</span>
      </p>
      <Button type="button" variant="outline" size="xs" onClick={onRunAnyway}>
        Run anyway
      </Button>
    </div>
  )
}
