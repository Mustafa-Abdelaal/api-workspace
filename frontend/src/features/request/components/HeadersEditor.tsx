import { useState } from 'react'
import { X, Plus, Lock, Eye, EyeOff } from 'lucide-react'
import { useUIStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { CopyValueButton } from '@/components/CopyValueButton'
import { VariableInput } from './VariableInput'
import { useAllVariableSuggestions } from '@/hooks/useAllVariableSuggestions'
import { getVisibleProjectDefaultHeaders } from '@/lib/headerDedupe'
import type { RequestHeader } from '@/types/request'
import type { ProjectDefaultHeader } from '@/types/project'
import type { EndpointAuthType } from '@/types/endpoint'
import type { AuthConfig } from '@/lib/authInjector'

interface HeadersEditorProps {
  tabId: string
  projectDefaultHeaders?: ProjectDefaultHeader[]
  authType?: EndpointAuthType
  authConfig?: AuthConfig | null
}

function getAuthHeaderRow(
  authType: EndpointAuthType | undefined,
  config: AuthConfig | null | undefined,
): { key: string; value: string } | null {
  if (!authType || authType === 'none' || authType === 'inherit') return null
  switch (authType) {
    case 'bearer':
      return {
        key: 'Authorization',
        value: `Bearer ${config?.token ?? (config?.tokenVariable ? `{{${config.tokenVariable}}}` : '<token>')}`,
      }
    case 'basic':
      return {
        key: 'Authorization',
        value: `Basic <encoded ${config?.username ?? (config?.usernameVariable ? `{{${config.usernameVariable}}}` : 'username')}>`,
      }
    case 'api_key':
      return {
        key: config?.keyHeader ?? 'X-API-Key',
        value: `{{${config?.keyVariable ?? 'api_key'}}}`,
      }
    default:
      return null
  }
}

const EMPTY_HEADERS: RequestHeader[] = []
const EMPTY_DISABLED: string[] = []

export function HeadersEditor({ tabId, projectDefaultHeaders, authType, authConfig }: HeadersEditorProps) {
  const headers = useUIStore((s) => s.requestDrafts[tabId]?.headers ?? EMPTY_HEADERS)
  const addHeader = useUIStore((s) => s.addHeader)
  const removeHeader = useUIStore((s) => s.removeHeader)
  const updateHeader = useUIStore((s) => s.updateHeader)
  const disabledProjectHeaders = useUIStore((s) => s.disabledProjectHeaders[tabId] ?? EMPTY_DISABLED)
  const toggleDisabledProjectHeader = useUIStore((s) => s.toggleDisabledProjectHeader)

  // Fetched once at this level and passed down — avoids redundant hook calls per row.
  const suggestions = useAllVariableSuggestions()

  // Shared with `ScenarioStepCard.tsx` — dedupes duplicate project-default rows
  // and suppresses any whose key an endpoint-specific header already overrides
  // (Phase 6.2 P0-2/P1-3).
  const visibleProjectDefaults = getVisibleProjectDefaultHeaders(projectDefaultHeaders ?? [], headers)

  const authHeaderRow = getAuthHeaderRow(authType, authConfig)
  const [authHeaderRevealed, setAuthHeaderRevealed] = useState(false)

  // Mask the auth header value when not revealed
  const maskedAuthValue = authHeaderRow
    ? authHeaderRow.value.replace(/^(Bearer|Basic)\s+.*$/i, (match) => {
        const prefix = match.startsWith('Bearer') ? 'Bearer' : 'Basic'
        return `${prefix} ${'•'.repeat(24)}`
      })
    : ''

  return (
    <div className="flex flex-col gap-1 p-2">
      {/* Auth-derived header — locked read-only row, managed via Auth tab */}
      {authHeaderRow && (
        <>
          <div className="group flex items-center gap-2 min-w-0">
            <div className="w-4 h-4 shrink-0" />
            <span
              className="flex-1 min-w-0 h-7 font-mono text-xs text-muted-foreground/70 flex items-center px-2 rounded border border-dashed border-yellow-400/20 truncate select-none"
              title={authHeaderRow.key}
            >
              {authHeaderRow.key}
            </span>
            <span
              className="flex-1 min-w-0 h-7 font-mono text-xs text-muted-foreground/70 flex items-center gap-1 px-2 rounded border border-dashed border-yellow-400/20 select-none"
              title={authHeaderRevealed ? authHeaderRow.value : 'Click to reveal'}
            >
              <span className="truncate">{authHeaderRevealed ? authHeaderRow.value : maskedAuthValue}</span>
              <CopyValueButton value={authHeaderRow.value} />
            </span>
            <span
              className="shrink-0 flex items-center gap-1"
              title="Derived from Auth tab — edit in Auth tab"
              aria-label="Auth-derived header"
            >
              <Lock size={9} className="text-yellow-600/50 dark:text-yellow-400/50" />
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground"
                onClick={() => setAuthHeaderRevealed((v) => !v)}
                aria-label={authHeaderRevealed ? 'Hide authorization value' : 'Show authorization value'}
              >
                {authHeaderRevealed ? <EyeOff size={12} /> : <Eye size={12} />}
              </Button>
            </span>
          </div>
          {(visibleProjectDefaults.length > 0 || headers.length > 0) && (
            <div className="h-px bg-border/20 my-0.5" />
          )}
        </>
      )}

      {/* Project default headers — shown as inherited, toggleable */}
      {visibleProjectDefaults.length > 0 && (
        <>
          {visibleProjectDefaults.map((ph) => {
            const isDisabled = disabledProjectHeaders.includes(ph.id)
            return (
              <div key={ph.id} className="group flex items-center gap-2 min-w-0">
                <Checkbox
                  checked={!isDisabled}
                  onCheckedChange={() => toggleDisabledProjectHeader(tabId, ph.id)}
                  aria-label={`Enable project header ${ph.key}`}
                />
                <span
                  className="flex-1 min-w-0 h-7 font-mono text-xs text-muted-foreground/70 flex items-center px-2 rounded border border-dashed border-border/40 truncate select-none"
                  title={ph.key}
                >
                  {ph.key}
                </span>
                <span
                  className="flex-1 min-w-0 h-7 font-mono text-xs text-muted-foreground/70 flex items-center gap-1 px-2 rounded border border-dashed border-border/40 select-none"
                  title={ph.value}
                >
                  <span className="truncate">{ph.value}</span>
                  <CopyValueButton value={ph.value} />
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
        <div key={header.id} className="group flex items-center gap-2 min-w-0">
          <Checkbox
            id={`header-enabled-${header.id}`}
            checked={header.enabled}
            onCheckedChange={(checked) =>
              updateHeader(tabId, header.id, { enabled: checked })
            }
            aria-label="Enable header"
          />
          <div className="flex-1 min-w-0">
            <VariableInput
              value={header.key}
              onChange={(key) => updateHeader(tabId, header.id, { key })}
              suggestions={suggestions}
              placeholder="Header name"
              aria-label="Header name"
              chips
            />
          </div>
          <div className="flex-1 min-w-0 h-7 flex items-center gap-1 px-2 rounded border border-input bg-input/30">
            <VariableInput
              value={header.value}
              onChange={(value) => updateHeader(tabId, header.id, { value })}
              suggestions={suggestions}
              placeholder="Value"
              aria-label="Header value"
              className="flex-1 min-w-0 bg-transparent border-0 shadow-none focus-visible:ring-0 p-0 h-7 text-xs font-mono text-foreground"
              chips
            />
            <CopyValueButton value={header.value} />
          </div>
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
