import { useMemo, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { Eye, EyeOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { listEnvironmentVariables } from '@/features/variables/api'
import { environmentVariableQueryKey } from '@/features/variables/queries/useEnvironments'
import type { Environment } from '@/types/variable'

interface EnvironmentComparisonDialogProps {
  environments: Environment[]
  open: boolean
  onOpenChange: (open: boolean) => void
}

// Mirrors GlobalVariablesPanel's own secret-like heuristic (2026-08-20 UX audit P2-11) —
// duplicated rather than imported since it's a two-line regex, and this dialog otherwise
// has no dependency on that file.
const SECRET_LIKE_KEY = /token|secret|password|passwd|auth|key|credential/i

function maskValue(value: string): string {
  return value ? '•'.repeat(Math.min(value.length, 16)) : ''
}

/** Read-only side-by-side view of every environment's variables (2026-08-20 UX audit
 * P2-11 remainder) — editing still happens one environment at a time in the Project tab;
 * this is purely a "what differs between Local and Staging" lookup, so it adds no second
 * mutation path for the same data. */
export function EnvironmentComparisonDialog({ environments, open, onOpenChange }: EnvironmentComparisonDialogProps) {
  const [revealSecrets, setRevealSecrets] = useState(false)

  const results = useQueries({
    queries: environments.map((env) => ({
      queryKey: environmentVariableQueryKey(env.id),
      queryFn: () => listEnvironmentVariables(env.id),
      enabled: open,
      staleTime: 0,
    })),
  })

  const isLoading = results.some((r) => r.isLoading)

  const rows = useMemo(() => {
    const byEnv = results.map((r) => r.data ?? [])
    const keys = new Set<string>()
    byEnv.forEach((vars) => vars.forEach((v) => keys.add(v.key)))
    const sortedKeys = Array.from(keys).sort((a, b) => a.localeCompare(b))
    return sortedKeys.map((key) => {
      const secretLike = SECRET_LIKE_KEY.test(key)
      const values = byEnv.map((vars) => vars.find((v) => v.key === key)?.value ?? null)
      const definedValues = values.filter((v): v is string => v !== null)
      const distinctValues = new Set(definedValues)
      // Only flag actual disagreement — a key missing from some environments (the far
      // more common case, e.g. a Staging-only feature flag) is not "drift" on its own.
      const diverges = distinctValues.size > 1
      return { key, secretLike, values, diverges }
    })
  }, [results])
  const hasSecretRow = rows.some((row) => row.secretLike)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader className="flex-row items-center justify-between gap-3 space-y-0">
          <DialogTitle className="text-sm font-medium">Compare Environments</DialogTitle>
          {hasSecretRow && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
              onClick={() => setRevealSecrets((v) => !v)}
            >
              {revealSecrets ? <EyeOff size={11} /> : <Eye size={11} />}
              {revealSecrets ? 'Hide secret values' : 'Reveal secret values'}
            </Button>
          )}
        </DialogHeader>

        {isLoading ? (
          <p className="text-xs text-muted-foreground px-1 py-4">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="text-xs text-muted-foreground px-1 py-4">
            No variables defined in any environment yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left py-1.5 pr-3 text-[10px] uppercase tracking-wide text-muted-foreground font-medium sticky left-0 bg-background">
                    Key
                  </th>
                  {environments.map((env) => (
                    <th
                      key={env.id}
                      className="text-left py-1.5 px-2 text-[10px] uppercase tracking-wide text-muted-foreground font-medium font-mono"
                    >
                      {env.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.key}
                    className={cn(
                      'border-b border-border/40 last:border-0',
                      row.diverges && 'bg-amber-500/5',
                    )}
                  >
                    <td className="py-1.5 pr-3 font-mono text-foreground font-medium sticky left-0 bg-background whitespace-nowrap">
                      {row.key}
                      {row.diverges && (
                        <span
                          className="ml-1.5 inline-block w-1.5 h-1.5 rounded-full bg-amber-500"
                          title="Values differ across environments"
                          aria-label="Values differ across environments"
                        />
                      )}
                    </td>
                    {row.values.map((value, i) => (
                      <td key={environments[i].id} className="py-1.5 px-2 font-mono text-muted-foreground max-w-40 truncate">
                        {value === null ? (
                          <span className="text-muted-foreground/50">—</span>
                        ) : row.secretLike && !revealSecrets ? (
                          maskValue(value)
                        ) : (
                          <span title={value}>{value || <span className="text-muted-foreground/50">(empty)</span>}</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
