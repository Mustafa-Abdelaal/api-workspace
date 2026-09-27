import { Button } from '@/components/ui/button'

interface SendButtonProps {
  onSend: () => void
  isLoading: boolean
}

export function SendButton({ onSend, isLoading }: SendButtonProps) {
  return (
    <Button
      size="sm"
      className="h-7 px-3 text-xs shrink-0 border-0 font-medium bg-primary text-primary-foreground hover:bg-primary/90"
      onClick={onSend}
      disabled={isLoading}
      aria-label={isLoading ? 'Sending request' : 'Send request'}
      title="Send (⌘/Ctrl+Enter)"
    >
      {isLoading ? 'Sending…' : 'Send'}
    </Button>
  )
}
