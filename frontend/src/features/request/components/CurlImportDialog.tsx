import { useState, useEffect, useRef } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { parseCurl } from '@/lib/parseCurl'
import type { ParsedCurl } from '@/lib/parseCurl'
import { useUIStore } from '@/lib/store'
import { useCreateEndpoint, useUpdateEndpoint } from '@/features/endpoints/queries/useEndpointMutations'
import { useExecutionStore } from '@/stores/executionStore'
import { useJournalStore } from '@/stores/journalStore'
import { dispatch } from '@/lib/requestDispatcher'
import type { HttpMethod } from '@/types/endpoint'
import type { RequestHeader } from '@/types/request'
import type { ExecutionRequest } from '@/types/execution'
import { methodColorClass } from '@/components/journal/journalUtils'

const VALID_METHODS = new Set<string>(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])

interface CurlImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function CurlImportDialog({ open, onOpenChange }: CurlImportDialogProps) {
  const [input, setInput] = useState('')
  const [parsed, setParsed] = useState<ParsedCurl | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const parseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const activeTabId = useUIStore((s) => s.activeTabId)
  const openTabs = useUIStore((s) => s.openTabs)
  const openTab = useUIStore((s) => s.openTab)
  const openScratchpad = useUIStore((s) => s.openScratchpad)
  const replaceDraft = useUIStore((s) => s.replaceDraft)
  const loadExampleIntoDraft = useUIStore((s) => s.loadExampleIntoDraft)
  const curlImportInitialInput = useUIStore((s) => s.curlImportInitialInput)
  const setCurlImportInitialInput = useUIStore((s) => s.setCurlImportInitialInput)

  const createEndpoint = useCreateEndpoint(selectedProjectId ?? '')
  const updateEndpoint = useUpdateEndpoint(selectedProjectId ?? '')

  const setLoading = useExecutionStore((s) => s.setLoading)
  const setSuccess = useExecutionStore((s) => s.setSuccess)
  const setError = useExecutionStore((s) => s.setError)
  const setLastExecutedRequest = useExecutionStore((s) => s.setLastExecutedRequest)
  const addEntry = useJournalStore((s) => s.addEntry)

  // Pre-populate from store when triggered via "Save as Endpoint…" from scratchpad
  useEffect(() => {
    if (open && curlImportInitialInput) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot trigger: curlImportInitialInput is set once and immediately cleared, so there is no cascading render risk
      setInput(curlImportInitialInput)
      setCurlImportInitialInput(null)
    }
  }, [open, curlImportInitialInput, setCurlImportInitialInput])

  // Debounced auto-parse on input change
  useEffect(() => {
    if (parseTimerRef.current) clearTimeout(parseTimerRef.current)
    const delay = input.trim() ? 300 : 0
    parseTimerRef.current = setTimeout(() => {
      if (!input.trim()) { setParsed(null); return }
      try { setParsed(parseCurl(input)) } catch { setParsed(null) }
    }, delay)
    return () => {
      if (parseTimerRef.current) clearTimeout(parseTimerRef.current)
    }
  }, [input])

  const method: HttpMethod = parsed && VALID_METHODS.has(parsed.method)
    ? (parsed.method as HttpMethod)
    : 'GET'

  const headerEntries = parsed ? Object.entries(parsed.headers) : []

  function handleClose() {
    setInput('')
    setParsed(null)
    onOpenChange(false)
  }

  async function handleRunOnly() {
    if (!parsed || isRunning) return

    const request: ExecutionRequest = {
      method: parsed.method,
      url: parsed.url,
      headers: { ...parsed.headers },
      body: parsed.body,
    }

    // If active tab is not an endpoint tab, open scratchpad and populate it
    const isEndpointTab = activeTabId != null && openTabs.find((t) => t.id === activeTabId)?.type === 'endpoint'
    if (!isEndpointTab) {
      openScratchpad()
      const draftHeaders: RequestHeader[] = Object.entries(parsed.headers).map(
        ([key, value]) => ({ id: crypto.randomUUID(), key, value, enabled: true }),
      )
      replaceDraft('scratchpad', {
        method: parsed.method as import('@/types/endpoint').HttpMethod,
        url: parsed.url,
        headers: draftHeaders,
        body: parsed.body ?? '',
      })
    }

    const tabId = isEndpointTab ? activeTabId! : 'scratchpad'
    setIsRunning(true)
    if (isEndpointTab && activeTabId) setLoading(activeTabId)
    setLastExecutedRequest(tabId, request)

    try {
      const result = await dispatch(request)
      if (result.response.status === 0) {
        setError(tabId, result.response.statusText)
      } else {
        setSuccess(tabId, result.response)
      }
      addEntry({
        id: crypto.randomUUID(),
        endpointName: null,
        method: request.method,
        url: request.url,
        status: result.response.status,
        durationMs: result.response.durationMs,
        timestamp: new Date().toISOString(),
        request,
        response: result.response,
      })
    } finally {
      setIsRunning(false)
    }

    handleClose()
  }

  function handleCreateEndpoint() {
    if (!parsed || !selectedProjectId) return

    // Derive path: strip base URL, keep pathname + no query string (params go to query_params)
    let path = parsed.url
    try {
      const u = new URL(parsed.url)
      path = u.pathname
    } catch {
      // relative or non-standard URL — use as-is
    }
    const nameParts = path.split('/').filter(Boolean)
    const name = nameParts.length > 0 ? nameParts[nameParts.length - 1] : path

    createEndpoint.mutate(
      { method, path, name: name.slice(0, 64) },
      {
        onSuccess: (endpoint) => {
          // Open the tab
          openTab({
            type: 'endpoint',
            id: endpoint.id,
            endpointId: endpoint.id,
            projectId: selectedProjectId,
          })

          // Pre-populate draft headers (exclude Authorization — will be stored in auth or kept as-is)
          const draftHeaders: RequestHeader[] = Object.entries(parsed.headers).map(
            ([key, value]) => ({ id: crypto.randomUUID(), key, value, enabled: true }),
          )
          loadExampleIntoDraft(endpoint.id, draftHeaders, parsed.body ?? '')

          // Persist query_params to the endpoint if any were extracted
          if (parsed.params.length > 0) {
            updateEndpoint.mutate({ id: endpoint.id, payload: { query_params: parsed.params } })
          }

          handleClose()
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose() }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-sm">Import from cURL</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <Textarea
            className="font-mono text-xs resize-none h-28"
            placeholder={'curl -X POST https://api.example.com/users \\\n  -H \'Content-Type: application/json\' \\\n  -d \'{"name":"Alice"}\''}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            autoFocus
            spellCheck={false}
            aria-label="cURL command"
          />

          {parsed && (
            <div className="border border-border rounded p-2 flex flex-col gap-2 bg-muted/10">
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className={methodColorClass(method)}>{method}</span>
                <span className="text-foreground/80 break-all truncate">{parsed.url}</span>
                {parsed.authType !== 'none' && (
                  <span className="ml-auto shrink-0 text-[10px] text-yellow-400 border border-yellow-400/30 rounded px-1 py-0.5">
                    {parsed.authType === 'bearer' ? 'Bearer' : 'Basic'}
                  </span>
                )}
              </div>

              {parsed.params.length > 0 && (
                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] text-muted-foreground uppercase tracking-wide">Params</span>
                  <table className="w-full text-xs font-mono">
                    <tbody>
                      {parsed.params.map((p, idx) => (
                        <tr key={idx} className="leading-5">
                          <td className="pr-3 text-muted-foreground whitespace-nowrap align-top">{p.key}</td>
                          <td className="text-foreground/80 break-all">{p.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {headerEntries.length > 0 && (
                <table className="w-full text-xs font-mono">
                  <tbody>
                    {headerEntries.map(([k, v]) => (
                      <tr key={k} className="leading-5">
                        <td className="pr-3 text-muted-foreground whitespace-nowrap align-top">{k}</td>
                        <td className="text-foreground/80 break-all">{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {parsed.body && (
                <pre className="text-[10px] font-mono bg-muted/20 rounded p-1.5 overflow-auto max-h-20 whitespace-pre-wrap break-all text-foreground/80">
                  {parsed.body}
                </pre>
              )}
            </div>
          )}

          {!selectedProjectId && (
            <p className="text-xs text-muted-foreground">Select a project first to create an endpoint.</p>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="ghost" size="sm" className="h-7 px-3 text-xs" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-3 text-xs"
            onClick={() => void handleRunOnly()}
            disabled={!parsed || isRunning}
          >
            {isRunning ? 'Running…' : 'Run Only'}
          </Button>
          <Button
            size="sm"
            className="h-7 px-3 text-xs"
            onClick={handleCreateEndpoint}
            disabled={!parsed || !selectedProjectId || createEndpoint.isPending}
          >
            {createEndpoint.isPending ? 'Creating…' : 'Create Endpoint'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
