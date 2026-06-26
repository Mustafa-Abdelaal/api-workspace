import { useEffect, useRef, useState } from 'react'
import { Copy, Check } from 'lucide-react'

interface CurlPreviewPanelProps {
  curl: string
  onClose: () => void
}

export function CurlPreviewPanel({ curl, onClose }: CurlPreviewPanelProps) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleMouseDown(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose()
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose])

  useEffect(() => {
    return () => { if (timerRef.current) clearTimeout(timerRef.current) }
  }, [])

  function handleCopy() {
    void navigator.clipboard.writeText(curl)
    if (timerRef.current) clearTimeout(timerRef.current)
    setCopied(true)
    timerRef.current = setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div
      ref={panelRef}
      className="mx-3 mb-1 relative border border-border rounded bg-muted/20"
    >
      <button
        type="button"
        className="absolute top-1.5 right-1.5 h-6 w-6 flex items-center justify-center rounded text-muted-foreground hover:text-foreground transition-colors"
        onClick={handleCopy}
        aria-label="Copy cURL command"
        title="Copy cURL"
      >
        {copied
          ? <Check className="h-3.5 w-3.5 text-emerald-500" />
          : <Copy className="h-3.5 w-3.5" />
        }
      </button>
      <pre className="font-mono text-[10px] text-foreground/80 p-2 pr-8 overflow-x-auto whitespace-pre-wrap break-all leading-relaxed">
        {curl}
      </pre>
    </div>
  )
}
