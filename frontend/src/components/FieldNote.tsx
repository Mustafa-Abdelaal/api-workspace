import { StickyNote } from 'lucide-react'
import { cn } from '@/lib/utils'

/** The team's note on a body field, query param or header (ADR 038 §3–§4), shown under its row. */
export function FieldNote({ id, note, className }: { id: string; note: string; className?: string }) {
  return (
    <p id={id} className={cn('flex items-start gap-1 text-[11px] leading-snug text-muted-foreground', className)}>
      <StickyNote size={11} aria-hidden="true" className="mt-px shrink-0" />
      <span className="sr-only">Team note:</span>{' '}
      <span className="min-w-0 break-words">{note}</span>
    </p>
  )
}
