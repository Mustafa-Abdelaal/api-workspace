import { Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isMacPlatform } from '@/lib/platform'

interface SendButtonProps {
  onSend: () => void
  isLoading: boolean
  /** When given, the button turns into Stop while a request is in flight. */
  onCancel?: () => void
}

export function SendButton({ onSend, isLoading, onCancel }: SendButtonProps) {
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
      size="sm"
      className="h-7 px-3 text-xs shrink-0 border-0 font-medium bg-primary text-primary-foreground hover:bg-primary/90"
      onClick={onSend}
      disabled={isLoading}
      aria-label={isLoading ? 'Sending request' : 'Send request'}
      title={isMacPlatform() ? 'Send (⌘↵)' : 'Send (Ctrl+↵)'}
    >
      {isLoading ? 'Sending…' : 'Send'}
    </Button>
  )
}
