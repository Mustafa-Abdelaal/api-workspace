import { useUIStore } from '@/lib/store'
import { Input } from '@/components/ui/input'
import { SendButton } from '@/components/request/SendButton'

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
      <SendButton onSend={onSend} isLoading={isLoading} />
    </div>
  )
}
