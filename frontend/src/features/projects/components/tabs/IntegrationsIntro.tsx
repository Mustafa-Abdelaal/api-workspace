import { useId, useState } from 'react'
import { InfoTip } from '@/components/InfoTip'
import { Button } from '@/components/ui/button'

/** The one line that opens Settings → Integrations; the long explanation of Source Sync sits behind **How it works**. */
export function IntegrationsIntro() {
  const [open, setOpen] = useState(false)
  const detailId = useId()
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <p className="text-xs text-muted-foreground">Your backend pushes its OpenAPI contract here.</p>
        <InfoTip label="integrations">
          Each integration has a key that names the project and a secret token that authorizes each push.
        </InfoTip>
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-6 px-1 text-xs"
          aria-expanded={open}
          aria-controls={detailId}
          onClick={() => setOpen((value) => !value)}
        >
          How it works
        </Button>
      </div>
      {open && (
        <p id={detailId} className="max-w-prose text-[11px] text-muted-foreground leading-relaxed">
          A backend can push its OpenAPI contract to this project. Postboy then creates and updates the
          project&apos;s endpoints, request schemas and resources from it. Each integration has a key that
          identifies the project and a secret token that authorizes the push. The endpoints it brings in are
          managed by sync: every push writes their contract, name, description and folder from the code, and
          keeps the values, headers, auth and examples your team adds here. A push that sends{' '}
          <code className="font-mono">&quot;override&quot;: false</code> rewrites only the contract parts that changed.
        </p>
      )}
    </div>
  )
}
