import { Button } from '@/components/ui/button'

interface SendButtonProps {
  onSend: () => void
  isLoading: boolean
}

export function SendButton({ onSend, isLoading }: SendButtonProps) {
  return (
    <Button
      size="sm"
      className="h-7 px-3 text-xs shrink-0 bg-blue-600 hover:bg-blue-700 text-white border-0 font-medium"
      onClick={onSend}
      disabled={isLoading}
      aria-label={isLoading ? 'Sending request' : 'Send request'}
      title="Send (⌘/Ctrl+Enter)"
    >
      {isLoading ? 'Sending…' : 'Send'}
    </Button>
  )
}
