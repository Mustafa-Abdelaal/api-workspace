import { cn } from '@/lib/utils'

/** Which side of the contract a field belongs to — decides which presence rule is worth marking. */
export type FieldSide = 'request' | 'response'

interface FieldFlagsProps {
  required: boolean
  nullable: boolean
  side: FieldSide
  className?: string
}

/**
 * A field's presence rules as plain word tags — the one way the app says "required", "optional"
 * and "nullable" (2026-10-04 Contract tab redesign; replaced a yellow dot, a `req`/`—` column and
 * a hollow circle). Each side marks what its reader has to act on: a request marks the fields a
 * sender must include (`required`), a response marks the keys a consumer must handle being absent
 * (`optional`). `nullable` shows on both. Never colour-coded — the word carries the meaning.
 */
export function FieldFlags({ required, nullable, side, className }: FieldFlagsProps) {
  const tags: string[] = []
  if (side === 'request' && required) tags.push('required')
  if (side === 'response' && !required) tags.push('optional')
  if (nullable) tags.push('nullable')
  if (tags.length === 0) return null

  return (
    <span className={cn('flex items-center gap-1 min-w-0', className)}>
      {tags.map((tag) => (
        <span
          key={tag}
          className={cn(
            'h-[18px] px-1.5 inline-flex items-center rounded-md border border-border text-[11px] leading-none whitespace-nowrap',
            tag === 'required' ? 'text-foreground' : 'text-muted-foreground',
          )}
        >
          {tag}
        </span>
      ))}
    </span>
  )
}
