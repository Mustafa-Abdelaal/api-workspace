import { useEffect, useRef, useState } from 'react'
import { X, CheckCircle2, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface Props {
  backendOnline: boolean
  dbOnline: boolean
  onClose: () => void
}

function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000)
  const m = Math.floor(s / 60)
  const ss = s % 60
  return `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
}

export function ColdStartPanel({ backendOnline, dbOnline, onClose }: Props) {
  const [startTime] = useState<number>(() => Date.now())
  const startRef = useRef(startTime)
  const [elapsed, setElapsed] = useState(0)

  const prevBackend = useRef(backendOnline)
  const prevDb = useRef(dbOnline)

  const [log, setLog] = useState<string[]>(() => {
    const entries: string[] = ['[00:00] Probing backend…']
    if (backendOnline) entries.push('[00:00] Backend online', '[00:00] Probing database…')
    if (dbOnline) entries.push('[00:00] Database online — all systems ready')
    return entries
  })

  useEffect(() => {
    const id = setInterval(() => setElapsed(Date.now() - startRef.current), 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (backendOnline && !prevBackend.current) {
      prevBackend.current = true
      const ts = formatElapsed(Date.now() - startRef.current)
      setLog((l) => [...l, `[${ts}] Backend online`, `[${ts}] Probing database…`])
    }
  }, [backendOnline])

  useEffect(() => {
    if (dbOnline && !prevDb.current) {
      prevDb.current = true
      const ts = formatElapsed(Date.now() - startRef.current)
      setLog((l) => [...l, `[${ts}] Database online — all systems ready`])
    }
  }, [dbOnline])

  const logEndRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [log])

  return (
    <div className="absolute right-0 top-full mt-1.5 z-50 w-72 rounded-md border border-border bg-popover shadow-lg text-xs font-mono">
      <div className="flex items-center justify-between px-3 py-2 border-b border-border">
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">System Status</span>
        <Button variant="ghost" size="sm" className="h-5 w-5 p-0" onClick={onClose} aria-label="Close status panel">
          <X size={10} />
        </Button>
      </div>

      <div className="px-3 py-2.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {backendOnline
              ? <CheckCircle2 size={12} className="text-green-700 dark:text-green-400 shrink-0" />
              : <Loader2 size={12} className="text-amber-700 dark:text-amber-400 shrink-0 animate-spin" />}
            <span className="text-foreground">Backend</span>
            <span className="text-muted-foreground/50">Render</span>
          </div>
          <span className="text-muted-foreground">~60 s</span>
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {dbOnline
              ? <CheckCircle2 size={12} className="text-green-700 dark:text-green-400 shrink-0" />
              : backendOnline
                ? <Loader2 size={12} className="text-amber-700 dark:text-amber-400 shrink-0 animate-spin" />
                : <Loader2 size={12} className="text-muted-foreground/30 shrink-0" />}
            <span className="text-foreground">Database</span>
            <span className="text-muted-foreground/50">Aiven MySQL</span>
          </div>
          <span className="text-muted-foreground">~5 min</span>
        </div>
      </div>

      <div className="px-3 pb-1 flex items-center justify-between text-[10px] text-muted-foreground">
        <span>Elapsed</span>
        <span>{formatElapsed(elapsed)}</span>
      </div>

      <div className="mx-3 mb-3 mt-1 rounded bg-muted/30 border border-border/60 p-2 h-[88px] overflow-y-auto text-[10px] text-muted-foreground leading-relaxed">
        {log.slice(-8).map((line, i) => (
          <div key={i}>{line}</div>
        ))}
        <div ref={logEndRef} />
      </div>
    </div>
  )
}
