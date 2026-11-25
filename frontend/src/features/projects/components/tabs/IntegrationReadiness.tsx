import { useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { MethodBadge } from '@/components/MethodBadge'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useIntegrationReadiness } from '@/features/projects/queries/useIntegrationReadiness'
import { useUIStore } from '@/lib/store'
import type { IntegrationReadiness as Readiness, ReadinessGap } from '@/types/integrationReadiness'
import type { ProjectIntegration } from '@/types/project'

/** The most endpoints the server lists per gap; its count covers them all. */
const LIST_CAP = 50

type GapKey = 'no_description' | 'no_example' | 'no_response_shape'

const GAPS: { key: GapKey; label: (count: number) => string; heading: string }[] = [
  { key: 'no_description', label: (n) => `${n} no description`, heading: 'Endpoints with no description' },
  {
    key: 'no_example',
    label: (n) => `${n} ${n === 1 ? 'field' : 'fields'} without example`,
    heading: 'Endpoints with request fields that have no example',
  },
  { key: 'no_response_shape', label: (n) => `${n} no response shape`, heading: 'Endpoints with no response shape' },
]

interface GapCountProps {
  gap: ReadinessGap
  label: string
  heading: string
  projectId: string
}

/** One gap's count; hover or click lists its endpoints, and choosing one opens it. */
function GapCount({ gap, label, heading, projectId }: GapCountProps) {
  const [open, setOpen] = useState(false)
  const openTab = useUIStore((s) => s.openTab)
  const setSelectedProject = useUIStore((s) => s.setSelectedProject)

  function openEndpoint(id: string) {
    setSelectedProject(projectId)
    openTab({ type: 'endpoint', id, endpointId: id, projectId })
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        openOnHover
        delay={200}
        className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400 hover:underline rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <TriangleAlert size={12} className="shrink-0" aria-hidden />
        {label}
      </PopoverTrigger>
      <PopoverContent className="w-80 p-2 flex flex-col gap-1">
        <p className="text-[11px] font-medium text-muted-foreground px-1">{heading}</p>
        <ul className="flex flex-col max-h-64 overflow-y-auto">
          {gap.endpoints.map((endpoint) => (
            <li key={`${endpoint.method} ${endpoint.path}`}>
              {endpoint.id ? (
                <button
                  type="button"
                  onClick={() => openEndpoint(endpoint.id as string)}
                  className="flex w-full items-center gap-2 rounded-sm px-1 py-0.5 text-left hover:bg-accent focus-visible:bg-accent outline-none"
                >
                  <MethodBadge method={endpoint.method} />
                  <span className="font-mono text-xs truncate">{endpoint.path}</span>
                </button>
              ) : (
                <span className="flex items-center gap-2 px-1 py-0.5" title="Not in this project's endpoints">
                  <MethodBadge method={endpoint.method} />
                  <span className="font-mono text-xs truncate text-muted-foreground">{endpoint.path}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
        {gap.endpoints.length >= LIST_CAP && (
          <p className="text-[11px] text-muted-foreground px-1">First {LIST_CAP}</p>
        )}
      </PopoverContent>
    </Popover>
  )
}

interface IntegrationReadinessProps {
  projectId: string
  integration: ProjectIntegration
}

/** What the integration's latest shared push leaves its readers without (SYNC-READINESS-REPORT), one
 *  short count per gap. Nothing before the first push, while loading, or when nothing is missing. */
export function IntegrationReadiness({ projectId, integration }: IntegrationReadinessProps) {
  const { data, isError } = useIntegrationReadiness(projectId, integration.id, integration.last_synced_at)

  if (isError) {
    return (
      <p
        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground"
        title="Couldn't check what the last push is missing. Reload to try again."
      >
        <TriangleAlert size={12} className="shrink-0" aria-hidden />
        Gaps unavailable
      </p>
    )
  }
  if (!data || data.synced_at === null) return null
  const readiness: Readiness = data
  const gaps = GAPS.filter((gap) => readiness[gap.key].count > 0)
  if (gaps.length === 0) return null

  return (
    <ul
      aria-label={`What the last ${readiness.environment ?? 'Manual'} push is missing`}
      className="flex flex-wrap gap-x-3 gap-y-0.5"
    >
      {gaps.map((gap) => (
        <li key={gap.key}>
          <GapCount
            gap={readiness[gap.key]}
            label={gap.label(readiness[gap.key].count)}
            heading={gap.heading}
            projectId={projectId}
          />
        </li>
      ))}
    </ul>
  )
}
