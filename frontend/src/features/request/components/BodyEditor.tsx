import { useUIStore } from '@/lib/store'
import { BODY_METHODS } from '@/lib/constants'
import type { HttpMethod } from '@/types/endpoint'

interface BodyEditorProps {
  tabId: string
  method: HttpMethod
}

/**
 * A raw JSON textarea for the request body.
 * Renders only when `method` supports a body (POST / PUT / PATCH).
 * Shows a non-blocking warning when the content is not valid JSON.
 */
export function BodyEditor({ tabId, method }: BodyEditorProps) {
  const body = useUIStore((s) => s.requestDrafts[tabId]?.body ?? '')
  const setDraftBody = useUIStore((s) => s.setDraftBody)

  if (!BODY_METHODS.has(method)) return null

  let isValidJson = true
  if (body.trim()) {
    try {
      JSON.parse(body)
    } catch {
      isValidJson = false
    }
  }

  return (
    <div className="flex flex-col gap-1.5 p-2">
      <textarea
        className="w-full min-h-36 bg-muted/30 border border-border rounded px-2 py-1.5 font-mono text-xs text-foreground resize-y focus:outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground"
        placeholder={'{\n  "key": "value"\n}'}
        value={body}
        onChange={(e) => setDraftBody(tabId, e.target.value)}
        aria-label="Request body"
        spellCheck={false}
      />
      {!isValidJson && (
        <p className="text-xs text-yellow-400" role="alert">
          Invalid JSON — the body will be sent as-is
        </p>
      )}
    </div>
  )
}
