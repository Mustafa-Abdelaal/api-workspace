import { X, Plus } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { VariableInput } from './VariableInput'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import type { RequestHeader } from '@/types/request'
import type { ProjectDefaultHeader } from '@/types/project'

interface HeadersEditorProps {
  tabId: string
  projectDefaultHeaders?: ProjectDefaultHeader[]
}

const EMPTY_HEADERS: RequestHeader[] = []
const EMPTY_DISABLED: string[] = []

export function HeadersEditor({ tabId, projectDefaultHeaders }: HeadersEditorProps) {
  const headers = useUIStore((s) => s.requestDrafts[tabId]?.headers ?? EMPTY_HEADERS)
  const addHeader = useUIStore((s) => s.addHeader)
  const removeHeader = useUIStore((s) => s.removeHeader)
  const updateHeader = useUIStore((s) => s.updateHeader)
  const disabledProjectHeaders = useUIStore((s) => s.disabledProjectHeaders[tabId] ?? EMPTY_DISABLED)
  const toggleDisabledProjectHeader = useUIStore((s) => s.toggleDisabledProjectHeader)

  // Fetched once at this level and passed down — avoids redundant hook calls per row.
  const suggestions = useAllVariableSuggestions()

  // Keys from endpoint-specific headers suppress matching project defaults from display
  const draftHeaderKeys = new Set(headers.filter((h) => h.key.trim()).map((h) => h.key.trim().toLowerCase()))
  const visibleProjectDefaults = (projectDefaultHeaders ?? []).filter(
    (ph) => !draftHeaderKeys.has(ph.key.trim().toLowerCase()),
  )

  return (
    <div className="flex flex-col gap-1 p-2">
      {/* Project default headers — shown as inherited, toggleable */}
      {visibleProjectDefaults.length > 0 && (
        <>
          {visibleProjectDefaults.map((ph) => {
            const isDisabled = disabledProjectHeaders.includes(ph.id)
            return (
              <div key={ph.id} className="flex items-center gap-2">
                <Checkbox
                  checked={!isDisabled}
                  onCheckedChange={() => toggleDisabledProjectHeader(tabId, ph.id)}
                  aria-label={`Enable project header ${ph.key}`}
                />
                <span
                  className="flex-1 h-7 font-mono text-xs text-muted-foreground/70 flex items-center px-2 rounded border border-dashed border-border/40 truncate select-none"
                  title={ph.key}
                >
                  {ph.key}
                </span>
                <span
                  className="flex-1 h-7 font-mono text-xs text-muted-foreground/70 flex items-center px-2 rounded border border-dashed border-border/40 truncate select-none"
                  title={ph.value}
                >
                  {ph.value}
                </span>
                <span
                  className="text-[9px] text-muted-foreground/40 shrink-0 text-right select-none"
                  title="Inherited from project"
                >
                  project
                </span>
              </div>
            )
          })}
          {headers.length > 0 && <div className="h-px bg-border/20 my-0.5" />}
        </>
      )}

      {headers.map((header) => (
        <div key={header.id} className="flex items-center gap-2">
          <Checkbox
            id={`header-enabled-${header.id}`}
            checked={header.enabled}
            onCheckedChange={(checked) =>
              updateHeader(tabId, header.id, { enabled: checked })
            }
            aria-label="Enable header"
          />
          <VariableInput
            value={header.key}
            onChange={(key) => updateHeader(tabId, header.id, { key })}
            suggestions={suggestions}
            placeholder="Header name"
            aria-label="Header name"
          />
          <VariableInput
            value={header.value}
            onChange={(value) => updateHeader(tabId, header.id, { value })}
            suggestions={suggestions}
            placeholder="Value"
            aria-label="Header value"
          />
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0"
            onClick={() => removeHeader(tabId, header.id)}
            aria-label="Remove header"
          >
            <X className="w-3 h-3" />
          </Button>
        </div>
      ))}

      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs text-muted-foreground self-start mt-1 flex items-center gap-1"
        onClick={() => addHeader(tabId)}
      >
        <Plus size={11} />
        Add Header
      </Button>
    </div>
  )
}
