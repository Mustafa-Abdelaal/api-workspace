import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { RedactedField, RedactedFieldLocation } from '@/lib/redactedPlaceholderFields'

const TAB_NAME: Record<RedactedFieldLocation, string> = { body: 'Body', headers: 'Headers', params: 'Params' }

interface RedactedPlaceholderNoteProps {
  fields: RedactedField[]
  /** Opens the Run view's tab that holds the field. */
  onOpenField: (location: RedactedFieldLocation) => void
  onSendAnyway: () => void
}

const EXPLANATION =
  "History and Examples keep [redacted] in place of a password or token. Type the real value, or send it as it is. A History tab can also send with your current login: see its Auth tab."

/**
 * The Run view's pause before a Send whose request still holds `[redacted]`, the placeholder a shared
 * copy (History, an Example) keeps in place of a password or token (UX-send-redacted-placeholder).
 * One line: names each field and opens its tab; **Send anyway** sends it as it is, for the rare request
 * where that text is meant. The longer explanation is the tooltip.
 */
export function RedactedPlaceholderNote({ fields, onOpenField, onSendAnyway }: RedactedPlaceholderNoteProps) {
  return (
    <div
      role="alert"
      title={EXPLANATION}
      className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-sm border border-amber-600/40 bg-amber-600/10 px-3 py-1.5 mx-3 mb-2 dark:border-amber-400/40 dark:bg-amber-400/10"
    >
      <AlertTriangle size={14} className="shrink-0 text-amber-800 dark:text-amber-400" aria-hidden="true" />
      <p className="flex-1 basis-48 min-w-0 break-words text-xs text-amber-800 dark:text-amber-400">
        Not sent:{' '}
        {fields.map((field, i) => (
          <span key={`${field.location}:${field.name}`}>
            {i > 0 && ', '}
            <button
              type="button"
              className="font-mono underline decoration-dotted underline-offset-2 hover:decoration-solid"
              onClick={() => onOpenField(field.location)}
              title={`Open ${TAB_NAME[field.location]} to fill in ${field.name}`}
            >
              {field.name}
            </button>
          </span>
        ))}{' '}
        still <span className="font-mono">[redacted]</span>
        <span className="sr-only">. {EXPLANATION}</span>
      </p>
      <Button type="button" variant="outline" size="xs" onClick={onSendAnyway}>
        Send anyway
      </Button>
    </div>
  )
}
