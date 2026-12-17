import { useId, useState } from 'react'
import { CopyValueButton } from '@/components/CopyValueButton'
import { InfoTip } from '@/components/InfoTip'
import { Button } from '@/components/ui/button'
import { useEnvironmentList } from '@/features/variables/queries/useEnvironments'
import { buildSyncSnippets, pickCiEnvironmentName, type SyncSnippetId } from '@/lib/syncSenderSnippets'
import { handleTablistKeyDown } from '@/lib/tablistKeys'
import { cn } from '@/lib/utils'

const INFO =
  'Scripts that push your OpenAPI file here. Store the project code as POSTBOY_SYNC_CODE; set POSTBOY_ENVIRONMENT to name the environment. Each one does a dry run first and stops on errors.'

interface SyncSenderKitProps {
  /** The project whose environment names fill the CI scripts. */
  projectId: string
  /** The integration's key, naming this row's kit for assistive tech. */
  integrationKey: string
  /** The integration's push URL (`syncUrl(integration.key)` in `IntegrationsTab`). */
  url: string
}

/** The tab strip and code block, mounted only while the box is open so it always opens on cURL. */
function SyncSenderPanel({ projectId, url }: { projectId: string; url: string }) {
  const { data: environments } = useEnvironmentList(projectId)
  const snippets = buildSyncSnippets(url, pickCiEnvironmentName(environments))
  const [selectedId, setSelectedId] = useState<SyncSnippetId>('curl')
  const baseId = useId()
  const panelId = `${baseId}-panel`
  const selected = snippets.find((snippet) => snippet.id === selectedId) ?? snippets[0]

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start justify-between gap-2">
        <div
          role="tablist"
          aria-label="Push script language"
          onKeyDown={handleTablistKeyDown}
          className="flex items-center overflow-x-auto min-w-0"
        >
          {snippets.map((snippet, index) => {
            const isSelected = snippet.id === selected.id
            return (
              <button
                key={snippet.id}
                id={`${baseId}-${snippet.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={panelId}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setSelectedId(snippet.id)}
                className={cn(
                  'h-6 px-2 text-[10px] font-medium border border-border transition-colors whitespace-nowrap',
                  index === 0 && 'rounded-l',
                  index === snippets.length - 1 && 'rounded-r',
                  index > 0 && 'border-l-0',
                  isSelected
                    ? 'bg-muted/60 text-foreground'
                    : 'bg-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {snippet.label}
              </button>
            )
          })}
        </div>
        <CopyValueButton key={selected.id} value={selected.code} label={`${selected.label} script`} className="opacity-100" />
      </div>
      <div role="tabpanel" id={panelId} aria-labelledby={`${baseId}-${selected.id}`}>
        <pre tabIndex={0} className="font-mono text-[11px] whitespace-pre overflow-auto max-h-64 rounded border border-border/50 bg-background p-2">
          <code>{selected.code}</code>
        </pre>
      </div>
    </div>
  )
}

/** "Push from your pipeline": closed-by-default copy-ready push scripts for one integration
 *  (SYNC-SENDER-KIT). The scripts read the code from `POSTBOY_SYNC_CODE`, so the box never holds a
 *  secret and every member who sees the row sees it. */
export function SyncSenderKit({ projectId, integrationKey, url }: SyncSenderKitProps) {
  const [open, setOpen] = useState(false)
  const detailId = useId()

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-6 px-1 text-xs"
          aria-expanded={open}
          aria-controls={detailId}
          onClick={() => setOpen((value) => !value)}
        >
          Push from your pipeline
        </Button>
        <InfoTip label="push scripts">{INFO}</InfoTip>
      </div>
      {open && (
        <div id={detailId} role="group" aria-label={`Push scripts for ${integrationKey}`}>
          <SyncSenderPanel projectId={projectId} url={url} />
        </div>
      )}
    </div>
  )
}
