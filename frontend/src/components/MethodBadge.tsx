import { cn } from '@/lib/utils'
import type { HttpMethod } from '@/types/endpoint'

// The anime effect for a method change (features/request/components/MethodSelector.tsx) draws the same colours as hex: change both together.
// GET/DELETE stay at -700 (measured 4.95-5.40:1 against the sidebar/tab-strip surfaces
// they render on). POST/PUT/PATCH were bumped to -800 — the prior -700 passed only
// against `background` (white, 4.81:1) and measurably failed (3.76-4.30:1) against the
// darker `--sidebar`/`--sidebar-accent` tokens rows actually composite onto (2026-08-17
// audit, "validated against the wrong background" finding).
// eslint-disable-next-line react-refresh/only-export-components -- METHOD_COLORS is a companion constant consumed by EndpointFormModal
export const METHOD_COLORS: Record<HttpMethod, string> = {
  GET: 'text-blue-700 dark:text-blue-400',
  POST: 'text-green-800 dark:text-green-400',
  PUT: 'text-yellow-800 dark:text-yellow-400',
  PATCH: 'text-orange-800 dark:text-orange-400',
  DELETE: 'text-red-700 dark:text-red-400',
}

interface MethodBadgeProps {
  method: HttpMethod
  className?: string
}

export function MethodBadge({ method, className }: MethodBadgeProps) {
  return (
    <span
      className={cn(
        'font-mono text-xs font-bold w-14 shrink-0 select-none',
        METHOD_COLORS[method],
        className,
      )}
    >
      {method}
    </span>
  )
}
