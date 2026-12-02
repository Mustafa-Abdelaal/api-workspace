import { useEffect, useRef } from 'react'
import { Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isMacPlatform } from '@/lib/platform'
import { playEffect } from '@/lib/sakuga'
import { useExecutionStore } from '@/stores/executionStore'
import type { ExecutionStatus } from '@/types/execution'

interface SendButtonProps {
  onSend: () => void
  isLoading: boolean
  /** When given, the button turns into Stop while a request is in flight. */
  onCancel?: () => void
  /** The tab whose Send this button starts — its result plays the effect on this button. */
  tabId?: string
}

export function SendButton({ onSend, isLoading, onCancel, tabId }: SendButtonProps) {
  const sendRef = useRef<HTMLButtonElement>(null)
  const execution = useExecutionStore((s) => (tabId ? s.tabs[tabId] : undefined))
  // The tab and status seen on the previous render: the effect fires on the transition into a
  // result, and the tab id keeps a switch from a loading tab to a finished one from firing.
  const previous = useRef<{ tabId: string | undefined; status: ExecutionStatus | undefined }>({
    tabId,
    status: undefined,
  })

  useEffect(() => {
    const before = previous.current
    previous.current = { tabId, status: execution?.status }
    if (!tabId || before.tabId !== tabId) return
    if (before.status !== 'loading' || execution?.status !== 'success') return
    // Stop puts the tab back to the status it showed before the Send — an earlier success
    // included — so only a Send that really landed plays.
    if (execution.stopped || !execution.response) return
    if (execution.response.status >= 200 && execution.response.status <= 299) {
      void playEffect(sendRef.current, 'send-ok')
    } else if (execution.response.status >= 400) {
      void playEffect(sendRef.current, 'send-fail')
    }
  }, [tabId, execution])

  if (isLoading && onCancel) {
    return (
      <Button
        size="sm"
        variant="outline"
        className="h-7 px-3 text-xs shrink-0 font-medium gap-1.5"
        onClick={onCancel}
        aria-label="Stop request"
        title="Stop this request"
      >
        <Square size={10} className="fill-current" aria-hidden="true" />
        Stop
      </Button>
    )
  }

  return (
    <Button
      ref={sendRef}
      size="sm"
      className="h-7 px-3 text-xs shrink-0 border-0 font-medium bg-primary text-primary-foreground hover:bg-primary/90"
      onClick={onSend}
      onPointerEnter={() => void playEffect(sendRef.current, 'send-hover')}
      onPointerDown={() => void playEffect(sendRef.current, 'send-press')}
      disabled={isLoading}
      aria-label={isLoading ? 'Sending request' : 'Send request'}
      title={isMacPlatform() ? 'Send (⌘↵)' : 'Send (Ctrl+↵)'}
    >
      {isLoading ? 'Sending…' : 'Send'}
    </Button>
  )
}
