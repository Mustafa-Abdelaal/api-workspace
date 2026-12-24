import { useId, useState } from 'react'
import { InfoTip } from '@/components/InfoTip'
import { Input } from '@/components/ui/input'
import { useUIStore } from '@/lib/store'
import { DISPATCH_TIMEOUT_MS } from '@/lib/requestDispatcher'
import { effectiveWaitSeconds, MAX_WAIT_SECONDS, parseWaitSeconds } from '@/lib/waitTime'

interface RequestSettingsEditorProps {
  tabId: string
  /** The saved endpoint's wait; absent for the Scratchpad. */
  savedWaitSeconds?: number | null
}

/** The request's Settings sub-tab: how long Send waits for a reply. Empty is the default. */
export function RequestSettingsEditor({ tabId, savedWaitSeconds }: RequestSettingsEditorProps) {
  const draft = useUIStore((s) => s.requestDrafts[tabId]?.waitSeconds)
  const setWaitSeconds = useUIStore((s) => s.setDraftWaitSeconds)
  const inputId = useId()
  const hintId = useId()
  const hint = `1–${MAX_WAIT_SECONDS} s. Empty: ${DISPATCH_TIMEOUT_MS / 1000} s direct, 30 s via the Postboy server`
  const wait = effectiveWaitSeconds(draft, savedWaitSeconds)
  // Kept only while a decimal is being typed: dropping the point at once would turn "1.5" into 15.
  const [typed, setTyped] = useState<string | null>(null)

  const change = (text: string) => {
    const next = text.replace(/[^\d.,]/g, '')
    setTyped(/[.,]/.test(next) ? next : null)
    setWaitSeconds(tabId, parseWaitSeconds(next))
  }

  return (
    <div className="p-3 flex items-center gap-2 text-xs">
      <label htmlFor={inputId} className="font-medium">Wait up to</label>
      <Input
        id={inputId}
        inputMode="numeric"
        className="h-7 w-20 text-xs font-mono"
        placeholder="Default"
        aria-describedby={hintId}
        value={typed !== null && parseWaitSeconds(typed) === wait ? typed : wait ?? ''}
        onChange={(e) => change(e.target.value)}
        onBlur={() => setTyped(null)}
      />
      <span>seconds</span>
      <InfoTip label="Wait up to">{hint}</InfoTip>
      {/* The field's own description: the hint is read on the input too, not only on the icon. */}
      <span id={hintId} className="sr-only">{hint}</span>
    </div>
  )
}
