import { useState } from 'react'

/** An image response drawn from its bytes. The text note stands in when the browser cannot decode them. */
export function ResponseImageView({ src, fallback }: { src: string; fallback: string }) {
  // The source that failed, not a flag: the next response gets its own try.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  if (failedSrc === src) {
    return (
      <pre
        data-sakuga-protected=""
        className="font-mono text-xs text-foreground bg-muted/30 rounded p-2 overflow-auto flex-1 min-h-24 whitespace-pre-wrap break-words"
      >
        {fallback}
      </pre>
    )
  }

  return (
    <div data-sakuga-protected="" className="flex items-center justify-center bg-muted/30 rounded p-2 flex-1 min-h-24 overflow-auto">
      <img src={src} alt="Response image" onError={() => setFailedSrc(src)} className="max-w-full max-h-full min-w-0 min-h-0 object-contain" />
    </div>
  )
}
