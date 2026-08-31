import { cn } from '@/lib/utils'

interface BoltDartIconProps {
  className?: string
}

/**
 * The Bolt Dart mark (ADR-023 §2.2) — Postboy's glyph. No letters, no ring/frame; a single
 * pointed dart shape. Never render this as a mascot, monogram, or badged/ringed icon — all
 * three were tried and explicitly rejected (ADR-023 §5).
 */
export function BoltDartIcon({ className }: BoltDartIconProps) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" fill="currentColor" className={cn('shrink-0', className)}>
      <polygon points="40,2 14,30 27,30 18,62 50,26 33,26" />
    </svg>
  )
}
