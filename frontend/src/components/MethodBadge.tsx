import { cn } from '@/lib/utils'
import type { HttpMethod } from '@/types/endpoint'

// eslint-disable-next-line react-refresh/only-export-components -- METHOD_COLORS is a companion constant consumed by EndpointFormModal
export const METHOD_COLORS: Record<HttpMethod, string> = {
  GET: 'text-blue-700 dark:text-blue-400',
  POST: 'text-green-700 dark:text-green-400',
  PUT: 'text-yellow-700 dark:text-yellow-400',
  PATCH: 'text-orange-700 dark:text-orange-400',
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
