import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Check } from 'lucide-react'
import { ReadableJson } from '@/components/ReadableJson'
import { LARGE_JSON_THRESHOLD_BYTES, parseJsonContainer } from '@/lib/readableJson'
import { copyToClipboard } from '@/lib/clipboard'

interface CurlPreviewPanelProps {
  curl: string
  /** The body carried by the command's `--data-raw`. A JSON object/list also renders as a
   *  readable section under the command (docs/rules/frontend.md "JSON Is Never the Only View");
   *  the command itself stays the exact JSON view. */
  body?: string | null
  onClose: () => void
}

export function CurlPreviewPanel({ curl, body, onClose }: CurlPreviewPanelProps) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const parsedBody = useMemo(
    () => (body && new TextEncoder().encode(body).length <= LARGE_JSON_THRESHOLD_BYTES ? parseJsonContainer(body) : null),
    [body],
  )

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

  async function handleCopy(anchor: Element) {
    if (!(await copyToClipboard(curl, anchor))) return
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
        onClick={(e) => void handleCopy(e.currentTarget)}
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
      {parsedBody?.ok && (
        <section aria-label="Request body, readable" className="border-t border-border p-2 flex flex-col gap-1">
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Body</span>
          <ReadableJson value={parsedBody.value} className="max-h-48 overflow-auto" />
        </section>
      )}
    </div>
  )
}
