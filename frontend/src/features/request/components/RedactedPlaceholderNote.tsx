import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { RedactedField, RedactedFieldLocation } from '@/lib/redactedPlaceholderFields'

const TAB_NAME: Record<RedactedFieldLocation, string> = { body: 'Body', headers: 'Headers', params: 'Params' }

interface RedactedPlaceholderNoteProps {
  fields: RedactedField[]
  /** Opens the Run view's tab that holds the field. */
  onOpenField: (location: RedactedFieldLocation) => void
  onSendAnyway: () => void
  /** A History tab sending as recorded, where the current settings would replace a paused field: the sentence
   *  that says what they add, and the button that switches the tab to them (it never sends). */
  currentSettingsOffer?: { sentence: string; onUse: () => void }
}

/**
 * The Run view's pause before a Send whose request still holds `[redacted]`, the placeholder a shared
 * copy (History, an Example) keeps in place of a password or token (UX-send-redacted-placeholder).
 * Names each field and opens its tab; **Send anyway** sends it as it is, for the rare request where
 * that text is meant.
 */
export function RedactedPlaceholderNote({ fields, onOpenField, onSendAnyway, currentSettingsOffer }: RedactedPlaceholderNoteProps) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-sm border border-amber-600/40 bg-amber-600/10 px-3 py-2 mx-3 mb-2 dark:border-amber-400/40 dark:bg-amber-400/10">
      <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-800 dark:text-amber-400" />
      <p className="flex-1 text-xs text-amber-800 dark:text-amber-400">
        Not sent yet:{' '}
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
        {fields.length === 1 ? 'still holds' : 'still hold'} <span className="font-mono">[redacted]</span>, the
        placeholder History and Examples keep instead of a password or token. Type the real value, or send it as it is.
        {currentSettingsOffer && <> {currentSettingsOffer.sentence}</>}
      </p>
      <div className="flex shrink-0 items-center gap-1.5">
        {currentSettingsOffer && (
          <Button type="button" variant="outline" size="xs" onClick={currentSettingsOffer.onUse}>
            Use current settings
          </Button>
        )}
        <Button type="button" variant="outline" size="xs" onClick={onSendAnyway}>
          Send anyway
        </Button>
      </div>
    </div>
  )
}
