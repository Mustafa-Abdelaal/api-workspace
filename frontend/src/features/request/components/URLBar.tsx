import { useUIStore } from '@/lib/store'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

interface URLBarProps {
  tabId: string
  onSend: () => void
  isLoading: boolean
}

export function URLBar({ tabId, onSend, isLoading }: URLBarProps) {
  const url = useUIStore((s) => s.requestDrafts[tabId]?.url ?? '')
  const setDraftUrl = useUIStore((s) => s.setDraftUrl)

  return (
    <div className="flex items-center gap-2 flex-1 min-w-0">
      <Input
        className="flex-1 min-w-0 h-7 font-mono text-xs"
        placeholder="https://api.example.com/path"
        value={url}
        onChange={(e) => setDraftUrl(tabId, e.target.value)}
        aria-label="Request URL"
        spellCheck={false}
      />
      <Button
        size="sm"
        className="h-7 px-3 text-xs shrink-0"
        onClick={onSend}
        disabled={isLoading}
        aria-label={isLoading ? 'Sending request' : 'Send request'}
      >
        {isLoading ? 'Sending…' : 'Send'}
      </Button>
    </div>
  )
}
