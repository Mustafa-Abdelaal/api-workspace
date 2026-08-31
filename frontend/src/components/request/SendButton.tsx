import { Button } from '@/components/ui/button'

interface SendButtonProps {
  onSend: () => void
  isLoading: boolean
}

export function SendButton({ onSend, isLoading }: SendButtonProps) {
  return (
    <Button
      size="sm"
      className="h-7 px-3 text-xs shrink-0 border-0 font-medium bg-primary text-primary-foreground hover:bg-primary/90 dark:rounded-none dark:[clip-path:polygon(8px_0,100%_0,100%_calc(100%-8px),calc(100%-8px)_100%,0_100%,0_8px)]"
      onClick={onSend}
      disabled={isLoading}
      aria-label={isLoading ? 'Sending request' : 'Send request'}
      title="Send (⌘/Ctrl+Enter)"
    >
      {isLoading ? 'Sending…' : 'Send'}
    </Button>
  )
}
