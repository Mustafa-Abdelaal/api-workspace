import { useMemo, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { Eye, EyeOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import { buildSecretKeyTest } from '@/lib/secretVariables'
import { usesProjectDefault } from '@/lib/interpolation'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { listEnvironmentVariables } from '@/features/variables/api'
import { environmentVariableQueryKey } from '@/features/variables/queries/useEnvironments'
import { useProjectVariableList } from '@/features/variables/queries/useProjectVariables'
import type { Environment } from '@/types/variable'

interface EnvironmentComparisonDialogProps {
  environments: Environment[]
  projectId: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

function maskValue(value: string): string {
  return value ? '•'.repeat(Math.min(value.length, 16)) : ''
}

function CellValue({ value, masked, className }: { value: string; masked: boolean; className?: string }) {
  if (masked) return <span className={className}>{maskValue(value)}</span>
  return (
    <span className={className} title={value}>
      {value || <span className="italic">(empty)</span>}
    </span>
  )
}

/** Read-only side-by-side view of every environment's variables (2026-08-20 UX audit
 * P2-11 remainder) — editing still happens one environment at a time in the Project tab;
 * this is purely a "what differs between Local and Staging" lookup, so it adds no second
 * mutation path for the same data. */
export function EnvironmentComparisonDialog({ environments, projectId, open, onOpenChange }: EnvironmentComparisonDialogProps) {
  const [revealSecrets, setRevealSecrets] = useState(false)

  const envResults = useQueries({
    queries: environments.map((env) => ({
      queryKey: environmentVariableQueryKey(env.id),
      queryFn: () => listEnvironmentVariables(env.id),
      enabled: open,
      staleTime: 0,
    })),
  })

  const { data: projectVars = [], isLoading: projectLoading, isError: projectError } = useProjectVariableList(projectId)

  const isLoading = projectLoading || envResults.some((r) => r.isLoading)
  const loadFailed = projectError || envResults.some((r) => r.isError)

  const rows = useMemo(() => {
    const byEnv = envResults.map((r) => r.data ?? [])
    // A key switched to Secret in the project or in any compared environment is masked in every column.
    const isSecretKey = buildSecretKeyTest(projectVars, ...byEnv)
    const projectKeys = new Set(projectVars.map((v) => v.key.trim()))
    const projectValues = new Map(projectVars.map((v) => [v.key.trim(), v.value ?? '']))
    const keys = new Set<string>()
    byEnv.forEach((vars) => vars.forEach((v) => keys.add(v.key)))
    projectVars.forEach((v) => keys.add(v.key.trim()))
    const sortedKeys = Array.from(keys).sort((a, b) => a.localeCompare(b))
    return sortedKeys.map((key) => {
      const secretLike = isSecretKey(key)
      const projectValue = projectValues.get(key) ?? null
      const hasProjectValue = projectKeys.has(key)
      const envValues = byEnv.map((vars) => vars.find((v) => v.key === key)?.value ?? null)
      const envCells = envValues.map((value) => {
        const isDefault = hasProjectValue && usesProjectDefault(key, value, projectKeys)
        const effectiveValue = isDefault ? projectValue : value
        return { value, isDefault, effectiveValue }
      })
      const effectiveValues = envCells.map((c) => c.effectiveValue).filter((v): v is string => v !== null)
      const distinctEffectiveValues = new Set(effectiveValues)
      // Only flag actual disagreement — a key missing from some environments (the far
      // more common case, e.g. a Staging-only feature flag) is not "drift" on its own.
      // Two environments both on the default do not differ; a custom value equal to the default does not differ.
      const diverges = distinctEffectiveValues.size > 1
      return { key, secretLike, projectValue, hasProjectValue, envCells, diverges }
    })
  }, [envResults, projectVars])

  const hasSecretRow = rows.some((row) => row.secretLike)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[min(90vw,72rem)] max-h-[85vh] overflow-y-auto">
        <DialogHeader className="flex-row items-center justify-between gap-3 space-y-0 pr-9">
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
        ) : loadFailed ? (
          <p className="text-xs text-destructive px-1 py-4" role="alert">
            Couldn't load all the variables, so this table could be incomplete. Close it and open it again to retry.
          </p>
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
                  <th className="text-left py-1.5 px-2 text-[10px] uppercase tracking-wide text-muted-foreground font-medium font-mono">
                    Project default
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
                    <td className="py-1.5 px-2 font-mono text-muted-foreground max-w-64 truncate">
                      {row.hasProjectValue ? (
                        <CellValue value={row.projectValue ?? ''} masked={row.secretLike && !revealSecrets} />
                      ) : (
                        <span>—</span>
                      )}
                    </td>
                    {row.envCells.map((cell, i) => (
                      <td key={environments[i].id} className="py-1.5 px-2 font-mono text-muted-foreground">
                        <div className="flex items-baseline gap-1 max-w-64">
                          {cell.isDefault ? (
                            <>
                              <CellValue
                                value={row.projectValue ?? ''}
                                masked={row.secretLike && !revealSecrets}
                                className="italic truncate"
                              />
                              <span className="shrink-0 text-[10px] text-muted-foreground">default</span>
                            </>
                          ) : cell.value === null ? (
                            <span>—</span>
                          ) : (
                            <>
                              <CellValue
                                value={cell.value}
                                masked={row.secretLike && !revealSecrets}
                                className={row.hasProjectValue ? 'text-foreground truncate' : 'truncate'}
                              />
                              {row.hasProjectValue && <span className="shrink-0 text-[10px] text-primary">custom</span>}
                            </>
                          )}
                        </div>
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
