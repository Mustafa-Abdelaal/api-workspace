import { AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { handleTablistKeyDown } from '@/lib/tablistKeys'

export type StepSection = 'request' | 'checks' | 'extract' | 'options'

export interface StepSectionTab {
  id: StepSection
  label: string
  /** How many things the section holds (checks, extract rules); shown beside the label when above 0. */
  count?: number
  /** The section holds something that would stop a save: an icon, never colour alone. */
  problem?: string
  /** The section holds a non-default setting (e.g. an own thread count): a dot, so it doesn't hide in a tab. */
  changed?: string
}

interface StepSectionTabsProps {
  stepKey: string
  stepNumber: number
  active: StepSection
  onChange: (section: StepSection) => void
  tabs: StepSectionTab[]
}

/** The open step's sections as small tabs (Request, Checks, Extract, Options) so one step is a
 *  screenful instead of five. Manual activation like the Form/Raw strips (`handleTablistKeyDown`);
 *  a count, a dot or a warning icon on the tab keeps a section's contents visible while it is not. */
export function StepSectionTabs({ stepKey, stepNumber, active, onChange, tabs }: StepSectionTabsProps) {
  return (
    <div
      role="tablist"
      aria-label={`Step ${stepNumber} sections`}
      onKeyDown={handleTablistKeyDown}
      className="flex items-center gap-0.5 border-b border-border/50"
    >
      {tabs.map((tab) => {
        const selected = tab.id === active
        // The count, dot and warning are drawn; the name says the same in words.
        const name = [tab.label, tab.count ? String(tab.count) : '', tab.problem ? `(${tab.problem})` : tab.changed ? `(${tab.changed})` : '']
          .filter(Boolean)
          .join(' ')
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`step-${stepKey}-tab-${tab.id}`}
            aria-label={name}
            aria-selected={selected}
            aria-controls={selected ? `step-${stepKey}-panel-${tab.id}` : undefined}
            tabIndex={selected ? 0 : -1}
            title={tab.problem ?? tab.changed}
            onClick={() => onChange(tab.id)}
            className={cn(
              '-mb-px h-6 px-2 inline-flex items-center gap-1 text-[11px] font-medium border-b-2 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-t-sm',
              selected
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {tab.label}
            {tab.count !== undefined && tab.count > 0 && (
              <span className="text-[10px] font-normal text-muted-foreground">{tab.count}</span>
            )}
            {tab.problem && <AlertTriangle size={10} className="text-amber-700 dark:text-amber-400" aria-hidden="true" />}
            {tab.changed && !tab.problem && <span className="h-1.5 w-1.5 rounded-full bg-foreground/60" aria-hidden="true" />}
          </button>
        )
      })}
    </div>
  )
}
