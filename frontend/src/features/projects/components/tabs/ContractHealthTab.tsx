import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowUpDown, FileCode2, Layers, Shield, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'
import { useUIStore } from '@/lib/store'
import { useEndpointList } from '@/features/endpoints/queries/useEndpointList'
import { useContractHealth } from '@/features/projects/queries/useContractHealth'
import { methodColorClass } from '@/components/journal/journalUtils'
import type { Project } from '@/types/project'
import { hasChangedSinceViewed, type ContractHealthRow } from '@/lib/contractHealth'

interface ContractHealthTabProps {
  project: Project
}

type SortKey = 'endpoint' | 'dto' | 'resource' | 'examples' | 'modified'

// One grid template for the header and every row, so the columns line up. Endpoint keeps a
// 12rem floor and takes the rest; the four fixed columns truncate (with a title) instead of
// squeezing it, and the table scrolls sideways below TABLE_MIN_WIDTH (e.g. beside the Variables panel).
const ROW_GRID = 'grid grid-cols-[minmax(12rem,1fr)_8rem_13rem_7rem_8rem] items-center gap-2 px-2'
const TABLE_MIN_WIDTH = 'min-w-[51rem]'

function exampleStatus(row: ContractHealthRow) {
  if (row.staleExampleCount > 0) {
    return {
      label: `${row.staleExampleCount} stale`,
      className: 'text-yellow-700 dark:text-yellow-400',
      Icon: AlertTriangle,
    }
  }
  if (row.exampleCount > 0) {
    return { label: 'Fresh', className: 'text-green-700 dark:text-green-400', Icon: ShieldCheck }
  }
  return { label: 'None', className: 'text-muted-foreground', Icon: Shield }
}

function SortHeader({
  label,
  active,
  dir,
  onClick,
  className,
}: {
  label: string
  active: boolean
  dir: 'asc' | 'desc'
  onClick: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('flex items-center gap-1 min-w-0 hover:text-foreground transition-colors', className)}
      title={label}
    >
      <span className="truncate">{label}</span>
      <ArrowUpDown
        size={9}
        className={cn(
          'shrink-0',
          active ? 'text-foreground' : 'text-muted-foreground/50',
          active && dir === 'desc' && 'rotate-180',
        )}
      />
    </button>
  )
}

export function ContractHealthTab({ project }: ContractHealthTabProps) {
  const { rows, isLoading, isError } = useContractHealth(project.id)
  const { data: endpoints = [] } = useEndpointList(project.id)
  const openTab = useUIStore((s) => s.openTab)
  const recordRecentEndpoint = useUIStore((s) => s.recordRecentEndpoint)
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'endpoint', dir: 'asc' })

  // Captures the prior "last viewed" value on mount, before markContractHealthViewed below
  // overwrites it to now — this is what lets a row be flagged as changed *since* that visit.
  const storedLastViewedAt = useUIStore((s) => s.contractHealthLastViewedAt[project.id] ?? null)
  const [previousViewedAt] = useState(storedLastViewedAt)
  const markContractHealthViewed = useUIStore((s) => s.markContractHealthViewed)
  useEffect(() => {
    markContractHealthViewed(project.id)
  }, [project.id, markContractHealthViewed])

  const sorted = useMemo(() => {
    const copy = [...rows]
    copy.sort((a, b) => {
      let cmp = 0
      switch (sort.key) {
        case 'endpoint':
          cmp = a.path.localeCompare(b.path)
          break
        case 'dto':
          cmp = Number(a.dtoLinked) - Number(b.dtoLinked)
          break
        case 'resource':
          cmp = Number(a.resourceLinked) - Number(b.resourceLinked)
          break
        case 'examples':
          cmp = a.staleExampleCount - b.staleExampleCount || a.exampleCount - b.exampleCount
          break
        case 'modified':
          cmp =
            (a.lastModifiedAt ? new Date(a.lastModifiedAt).getTime() : 0) -
            (b.lastModifiedAt ? new Date(b.lastModifiedAt).getTime() : 0)
          break
      }
      return sort.dir === 'asc' ? cmp : -cmp
    })
    return copy
  }, [rows, sort])

  function toggleSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }))
  }

  function handleOpen(row: ContractHealthRow) {
    const endpoint = endpoints.find((e) => e.id === row.endpointId)
    if (!endpoint) return
    openTab({ type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId: project.id })
    recordRecentEndpoint({
      endpointId: endpoint.id,
      projectId: project.id,
      method: endpoint.method,
      name: endpoint.name ?? endpoint.path,
      path: endpoint.path,
    })
  }

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-6 w-4/5" />
        <Skeleton className="h-6 w-3/5" />
      </div>
    )
  }

  if (isError) {
    return <p className="text-xs text-muted-foreground">Failed to load contract health.</p>
  }

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center">
        <FileCode2 size={20} className="text-muted-foreground" />
        <p className="text-xs text-muted-foreground">No endpoints yet.</p>
        <p className="text-[11px] text-muted-foreground max-w-[260px] leading-relaxed">
          Once this project has endpoints, this view shows which ones have no request schema,
          no linked resource, or examples that no longer match the current contract.
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-0.5">
      <p className="text-[11px] text-muted-foreground mb-2 max-w-md">
        Which endpoints have no request schema, no linked resource, or examples that no longer
        match the current contract. Click a row to open that endpoint.
      </p>

      <div className="overflow-x-auto">
        <div className={cn('flex flex-col gap-0.5', TABLE_MIN_WIDTH)}>
          {/* Column header */}
          <div className={cn(ROW_GRID, 'py-1 text-[10px] font-medium text-muted-foreground uppercase tracking-wide border-b border-border/50')}>
            <SortHeader
              label="Endpoint"
              active={sort.key === 'endpoint'}
              dir={sort.dir}
              onClick={() => toggleSort('endpoint')}
              className="min-w-0"
            />
            <SortHeader
              label="Request Schema"
              active={sort.key === 'dto'}
              dir={sort.dir}
              onClick={() => toggleSort('dto')}
            />
            <SortHeader
              label="Response Resource"
              active={sort.key === 'resource'}
              dir={sort.dir}
              onClick={() => toggleSort('resource')}
            />
            <SortHeader
              label="Examples"
              active={sort.key === 'examples'}
              dir={sort.dir}
              onClick={() => toggleSort('examples')}
            />
            <SortHeader
              label="Last Modified"
              active={sort.key === 'modified'}
              dir={sort.dir}
              onClick={() => toggleSort('modified')}
            />
          </div>

          {sorted.map((row) => {
            const status = exampleStatus(row)
            return (
              <button
                key={row.endpointId}
                type="button"
                className={cn(ROW_GRID, 'h-8 rounded border border-transparent hover:border-border hover:bg-muted/30 transition-colors text-left')}
                onClick={() => handleOpen(row)}
                // The response shape is otherwise only in the cell's hover title, so it rides in the row's name.
                aria-label={`Open ${row.name ?? row.path}${row.resourceLinked ? ` — returns ${row.resourceName}, ${row.responseShape}` : ''}`}
              >
                <span className="min-w-0 flex items-center gap-2">
                  <span className={cn('shrink-0 font-mono text-[10px] font-medium', methodColorClass(row.method))}>
                    {row.method}
                  </span>
                  <span className="truncate text-xs text-foreground font-mono" title={row.path}>
                    {row.name ?? row.path}
                  </span>
                </span>

                <span
                  className="min-w-0 flex items-center gap-1 text-xs"
                  title={row.dtoLinked ? `${row.dtoFieldCount} field${row.dtoFieldCount === 1 ? '' : 's'}` : 'None'}
                >
                  {row.dtoLinked ? (
                    <>
                      <FileCode2 size={11} className="shrink-0 text-muted-foreground" />
                      <span className="truncate text-foreground">
                        {row.dtoFieldCount} field{row.dtoFieldCount === 1 ? '' : 's'}
                      </span>
                    </>
                  ) : (
                    <span className="truncate text-muted-foreground">None</span>
                  )}
                </span>

                <span
                  className="min-w-0 flex items-center gap-1 text-xs"
                  title={row.resourceLinked ? [row.resourceName, row.responseShape].filter(Boolean).join(' — ') : 'None linked'}
                >
                  {row.resourceLinked ? (
                    <>
                      <Layers size={11} className="shrink-0 text-muted-foreground" />
                      <span className="truncate text-foreground">{row.resourceName}</span>
                      {/* The counts stay visible; only the name truncates. */}
                      <span className="shrink-0 text-muted-foreground">
                        · {row.resourceFieldCount}
                        {row.extraFieldCount > 0 && ` + ${row.extraFieldCount} extra`}
                      </span>
                    </>
                  ) : (
                    <span className="truncate text-muted-foreground">None linked</span>
                  )}
                </span>

                <span className={cn('min-w-0 flex items-center gap-1 text-xs', status.className)} title={status.label}>
                  <status.Icon size={11} className="shrink-0" />
                  <span className="truncate">{status.label}</span>
                </span>

                <span
                  className="min-w-0 flex items-center gap-1.5 text-xs text-muted-foreground"
                  title={row.lastModifiedAt ? new Date(row.lastModifiedAt).toLocaleString() : undefined}
                >
                  {hasChangedSinceViewed(row, previousViewedAt) && (
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500"
                      title="Changed since you last viewed this project's Contract Health tab"
                      aria-label="Changed since last viewed"
                    />
                  )}
                  <span className="truncate">
                    {row.lastModifiedAt ? new Date(row.lastModifiedAt).toLocaleString() : '—'}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
