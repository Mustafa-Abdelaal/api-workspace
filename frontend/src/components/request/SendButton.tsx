import { Button } from '@/components/ui/button'

interface SendButtonProps {
  onSend: () => void
  isLoading: boolean
}

export function SendButton({ onSend, isLoading }: SendButtonProps) {
  return (
    <Button
      size="sm"
      className="h-7 px-3 text-xs shrink-0"
      onClick={onSend}
      disabled={isLoading}
      aria-label={isLoading ? 'Sending request' : 'Send request'}
    >
      {isLoading ? 'Sending…' : 'Send'}
    </Button>
  )
}
