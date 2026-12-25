import { useState, useEffect, useMemo, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Paperclip } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { JsonBlock } from '@/components/ReadableJson'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { parseCurl, parseFormBody } from '@/lib/parseCurl'
import type { ParsedCurl } from '@/lib/parseCurl'
import { inferJsonTypes } from '@/lib/inferJsonTypes'
import { useUIStore } from '@/lib/store'
import { useProjectList } from '@/features/projects/queries/useProjectList'
import { useCreateEndpoint, useUpdateEndpoint } from '@/features/endpoints/queries/useEndpointMutations'
import { createDTO } from '@/features/dtos/api'
import { createFieldForDTO } from '@/features/fields/api'
import { dtoQueryKey } from '@/features/dtos/queries/useDTOQuery'
import { useExecutionStore } from '@/stores/executionStore'
import { useJournalStore } from '@/stores/journalStore'
import { dispatch } from '@/lib/requestDispatcher'
import { multipartParts } from '@/lib/multipartBody'
import { getPickedFile } from '@/lib/multipartFiles'
import { normalizeHeaderKey } from '@/lib/headerDedupe'
import type { HttpMethod } from '@/types/endpoint'
import type { RequestHeader } from '@/types/request'
import type { ExecutionRequest } from '@/types/execution'
import type { CreateFieldPayload } from '@/types/field'
import { methodColorClass } from '@/components/journal/journalUtils'

/**
 * Infer Request DTO fields from a parsed cURL body — mirrors `inferFromFormRows`'s
 * own field-shape mapping so this produces the same `CreateFieldPayload` shape the
 * rest of the app already writes DTOs from (see `CreateDTOFromBodyDialog.tsx`).
 */
function inferDTOFieldsFromCurlBody(parsed: ParsedCurl): CreateFieldPayload[] {
  // A Binary body's text is the saved file name, not JSON fields.
  if (!parsed.body || parsed.binary) return []

  // A file isn't a field of the schema: only a Form-data body's Text rows are.
  if (parsed.multipart) {
    return parsed.multipart
      .filter((r) => r.kind === 'text' && r.key)
      .map((r) => ({ name: r.key, type: 'string' as const, required: true, nullable: false }))
  }

  if (parsed.bodyMode === 'form') {
    return parseFormBody(parsed.body)
      .filter((p) => p.key)
      .map((p) => ({ name: p.key, type: 'string' as const, required: true, nullable: false }))
  }

  let json: unknown
  try {
    json = JSON.parse(parsed.body)
  } catch {
    return []
  }
  if (json === null || typeof json !== 'object' || Array.isArray(json)) return []

  const { fields } = inferJsonTypes(json)
  return fields.map((f) => ({
    name: f.key,
    type: f.type,
    required: !f.nullable,
    nullable: f.nullable,
  }))
}

/**
 * Endpoint paths are always relative to the project's own Base URL (see
 * `combineBaseAndPath` in `URLBar.tsx`) — there is no per-endpoint host override, so
 * `handleCreateEndpoint` always keeps only the pathname from a pasted curl URL and
 * silently sends future requests to the project's Base URL instead. That's the
 * architecturally correct behavior, not a bug — but it used to happen with zero
 * signal, letting a re-sent imported request quietly hit the wrong server (Phase 6.2
 * impeccable critique). Returns a human-readable warning when the two hosts differ,
 * or null when they match / can't be compared (relative URL, no project base URL set).
 */
function describeHostMismatch(curlUrl: string, projectBaseUrl: string | null | undefined): string | null {
  if (!projectBaseUrl) return null
  let curlHost: string
  let projectHost: string
  try {
    curlHost = new URL(curlUrl).host
    projectHost = new URL(projectBaseUrl).host
  } catch {
    return null
  }
  if (curlHost === projectHost) return null
  return `This command targets ${curlHost}, but requests will use this project's Base URL (${projectHost}) — only the path is imported.`
}

const VALID_METHODS = new Set<string>(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])

/** A File part in the preview: its name, with the reminder that the file itself isn't imported. */
function FilePartValue({ fileName }: { fileName: string }) {
  const hint = 'File: choose it before Send'
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        aria-label={`${fileName}, ${hint}`}
        className="flex items-center gap-1 max-w-full text-left border-0 bg-transparent p-0 cursor-default rounded-sm focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Paperclip size={12} className="shrink-0 text-muted-foreground" />
        <span className="min-w-0 break-all">{fileName}</span>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start">{hint}</TooltipContent>
    </Tooltip>
  )
}

interface CurlImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function CurlImportDialog({ open, onOpenChange }: CurlImportDialogProps) {
  const [input, setInput] = useState('')
  const commandInputRef = useRef<HTMLTextAreaElement>(null)
  const [parsed, setParsed] = useState<ParsedCurl | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const parseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const selectedProjectId = useUIStore((s) => s.selectedProjectId)
  const openTab = useUIStore((s) => s.openTab)
  const recordRecentEndpoint = useUIStore((s) => s.recordRecentEndpoint)
  const openScratchpad = useUIStore((s) => s.openScratchpad)
  const replaceDraft = useUIStore((s) => s.replaceDraft)
  const initDraft = useUIStore((s) => s.initDraft)
  const loadExampleIntoDraft = useUIStore((s) => s.loadExampleIntoDraft)

  const createEndpoint = useCreateEndpoint(selectedProjectId ?? '')
  const updateEndpoint = useUpdateEndpoint(selectedProjectId ?? '')
  const queryClient = useQueryClient()
  const { data: projects } = useProjectList()
  const selectedProject = projects?.find((p) => p.id === selectedProjectId)

  const setSuccess = useExecutionStore((s) => s.setSuccess)
  const setError = useExecutionStore((s) => s.setError)
  const setLastExecutedRequest = useExecutionStore((s) => s.setLastExecutedRequest)
  const addEntry = useJournalStore((s) => s.addEntry)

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
  const dtoFieldsPreview = useMemo(() => (parsed ? inferDTOFieldsFromCurlBody(parsed) : []), [parsed])
  const hostMismatch = parsed ? describeHostMismatch(parsed.url, selectedProject?.base_url) : null

  function handleClose() {
    setInput('')
    setParsed(null)
    onOpenChange(false)
  }

  async function handleRunOnly() {
    if (!parsed || isRunning) return

    // Run Only is a throwaway send, so it gets a new quick-request tab: running it in an open
    // tab would overwrite that tab's URL, body and unsaved edits.
    const tabId = openScratchpad()

    // Populate the panel (URL/method/headers/body + form rows) to match what's
    // actually about to run.
    const draftHeaders: RequestHeader[] = Object.entries(parsed.headers).map(
      ([key, value]) => ({ id: crypto.randomUUID(), key, value, enabled: true }),
    )
    replaceDraft(tabId, {
      method: parsed.method as import('@/types/endpoint').HttpMethod,
      url: parsed.url,
      headers: draftHeaders,
      body: parsed.body ?? '',
      ...(parsed.multipart && { multipart: parsed.multipart }),
      ...(parsed.binary && { binary: parsed.binary }),
    })
    // Seed formRows[tabId] under the Form-mode default — same mechanism
    // handleCreateEndpoint already uses for endpoint tabs (loadExampleIntoDraft
    // parses the JSON body into rows when bodyMode is 'form'). A Form-data or Binary body's rows
    // are already in place.
    if (!parsed.multipart && !parsed.binary) loadExampleIntoDraft(tabId, draftHeaders, parsed.body ?? '')

    // Form-data and Binary go out from the tab's rows. The tab is new, so no file is picked on them yet and
    // `dispatch` refuses a command that names one with "Choose the file again".
    const binaryRow = parsed.binary ? useUIStore.getState().multipartRows[tabId]?.find((r) => r.kind === 'binary') : undefined
    // As on Send: the boundary is the sender's to write, so a pasted Content-Type doesn't go out with Form-data.
    const sentHeaders = Object.fromEntries(
      Object.entries(parsed.headers).filter(([key]) => !(parsed.multipart && normalizeHeaderKey(key) === 'content-type')),
    )
    const request: ExecutionRequest = {
      method: parsed.method,
      url: parsed.url,
      headers: sentHeaders,
      body: parsed.multipart || parsed.binary ? null : parsed.body,
      ...(parsed.multipart && { multipart: multipartParts(useUIStore.getState().multipartRows[tabId] ?? []) }),
      ...(binaryRow && { binary: { fileId: binaryRow.id, fileName: binaryRow.fileName ?? '', size: getPickedFile(binaryRow.id)?.size ?? 0 } }),
    }
    setIsRunning(true)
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
        endpointId: null,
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

    const endpointAuthType = parsed.authType
    const endpointAuthConfig = parsed.authConfig
      ? { type: endpointAuthType, ...parsed.authConfig }
      : null

    createEndpoint.mutate(
      {
        method,
        path,
        name: name.slice(0, 64),
        auth_type: endpointAuthType,
        auth_config: endpointAuthConfig,
        // A Form-data body is saved with the endpoint: its rows and the files' names, never the files.
        ...(parsed.multipart && { body: parsed.body, body_mode: 'multipart' as const }),
        // A Binary body is saved as the file's name only.
        ...(parsed.binary && { body: parsed.body, body_mode: 'binary' as const }),
      },
      {
        onSuccess: (endpoint) => {
          // Open the tab
          openTab({
            type: 'endpoint',
            id: endpoint.id,
            endpointId: endpoint.id,
            projectId: selectedProjectId,
          })
          recordRecentEndpoint({
            endpointId: endpoint.id,
            projectId: selectedProjectId,
            method: endpoint.method,
            name: endpoint.name ?? endpoint.path,
            path: endpoint.path,
          })

          // Pre-populate draft headers, excluding Authorization when it was captured as
          // endpoint auth config above — otherwise the raw header row always wins at send
          // time (useExecuteRequest skips auth injection when an Authorization header is
          // present), silently making the Auth tab's config a no-op.
          const draftHeaders: RequestHeader[] = Object.entries(parsed.headers)
            .filter(([key]) => !(endpointAuthConfig && key.trim().toLowerCase() === 'authorization'))
            .map(([key, value]) => ({ id: crypto.randomUUID(), key, value, enabled: true }))
          // initDraft must run synchronously here, before loadExampleIntoDraft — RequestPanel's
          // own initDraft (mount effect) fires too late, after this handler already returns, so
          // loadExampleIntoDraft would otherwise no-op against a draft that doesn't exist yet.
          if (parsed.multipart || parsed.binary) {
            initDraft(endpoint.id, { method, url: path, headers: draftHeaders, body: parsed.body ?? '', bodyMode: parsed.binary ? 'binary' : 'multipart' })
            // The row, seeded from that body, now holds the file name; the text would show up as a field in Fields.
            if (parsed.binary) useUIStore.getState().setDraftBody(endpoint.id, '')
          } else {
            initDraft(endpoint.id, { method, url: path, headers: draftHeaders })
            loadExampleIntoDraft(endpoint.id, draftHeaders, parsed.body ?? '')
          }

          // Persist query_params to the endpoint if any were extracted
          if (parsed.params.length > 0) {
            updateEndpoint.mutate({ id: endpoint.id, payload: { query_params: parsed.params } })
          }

          // Create a Request DTO from the parsed body, same as Postman import does
          // for its own request bodies — fire-and-forget, matching the query_params
          // call above; a failure here shouldn't block the endpoint itself existing.
          // Reuses the same fields already shown in the preview (`dtoFieldsPreview`)
          // rather than re-deriving them, so what's created always matches what was shown.
          if (dtoFieldsPreview.length > 0) {
            void createDTO(endpoint.id, {}).then(async (dto) => {
              await Promise.all(dtoFieldsPreview.map((field) => createFieldForDTO(dto.id, field)))
              void queryClient.invalidateQueries({ queryKey: dtoQueryKey(endpoint.id) })
            })
          }

          handleClose()
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose() }}>
      <DialogContent className={parsed ? 'sm:max-w-2xl w-full overflow-hidden' : 'sm:max-w-lg w-full overflow-hidden'} initialFocus={commandInputRef}>
        <DialogHeader>
          <DialogTitle className="text-sm">Import from cURL</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-3 min-w-0">
          <Textarea
            className="font-mono text-xs resize-none h-28"
            ref={commandInputRef}
            placeholder={'curl -X POST https://api.example.com/users \\\n  -H \'Content-Type: application/json\' \\\n  -d \'{"name":"Alice"}\''}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            spellCheck={false}
            aria-label="cURL command"
          />

          {parsed && (
            <div className="border border-border rounded p-2 flex flex-col gap-2 bg-muted/10 min-w-0 max-w-full">
              <div className="flex items-center gap-2 text-xs font-mono min-w-0">
                <span className={`shrink-0 ${methodColorClass(method)}`}>{method}</span>
                <span className="min-w-0 flex-1 text-foreground/80 break-all truncate">{parsed.url}</span>
                {parsed.authType !== 'none' && (
                  <span className="ml-auto shrink-0 text-[10px] text-yellow-700 dark:text-yellow-400 border border-yellow-400/30 rounded px-1 py-0.5 whitespace-nowrap">
                    {parsed.authType === 'bearer' ? 'Bearer' : 'Basic'}
                  </span>
                )}
              </div>

              {parsed.params.length > 0 && (
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-[10px] text-muted-foreground uppercase tracking-wide">Params</span>
                  <table className="w-full table-fixed text-xs font-mono">
                    <colgroup>
                      <col className="w-[35%]" />
                      <col className="w-[65%]" />
                    </colgroup>
                    <tbody>
                      {parsed.params.map((p, idx) => (
                        <tr key={idx} className="leading-5">
                          <td className="pr-3 text-muted-foreground truncate align-top">{p.key}</td>
                          <td className="text-foreground/80 break-all min-w-0">{p.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {headerEntries.length > 0 && (
                <table className="w-full table-fixed text-xs font-mono">
                  <colgroup>
                    <col className="w-[35%]" />
                    <col className="w-[65%]" />
                  </colgroup>
                  <tbody>
                    {headerEntries.map(([k, v]) => (
                      <tr key={k} className="leading-5">
                        <td className="pr-3 text-muted-foreground truncate align-top">{k}</td>
                        <td className="text-foreground/80 break-all min-w-0">{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {parsed.body && (
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-[10px] text-muted-foreground uppercase tracking-wide">Body</span>
                  {parsed.multipart ? (
                    // A Form-data body's text is Postboy's saved form, not what is sent: show the parts.
                    <table className="w-full table-fixed text-xs font-mono">
                      <colgroup>
                        <col className="w-[35%]" />
                        <col className="w-[65%]" />
                      </colgroup>
                      <tbody>
                        {parsed.multipart.map((row) => (
                          <tr key={row.id} className="leading-5">
                            <td className="pr-3 text-muted-foreground truncate align-top" title={row.key}>{row.key}</td>
                            <td className="text-foreground/80 break-all min-w-0">
                              {row.kind === 'file' ? <FilePartValue fileName={row.fileName || 'File'} /> : row.value}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : parsed.binary ? (
                    // A Binary body is the file's name, not text to read as JSON.
                    <span className="text-xs font-mono min-w-0">
                      <FilePartValue fileName={parsed.binary.fileName || 'File'} />
                    </span>
                  ) : (
                    // Readable first, exact JSON one switch away (Rules 13/14); non-JSON renders verbatim.
                    <JsonBlock text={parsed.body} label="Request body" />
                  )}
                </div>
              )}

              {parsed.skippedFiles.length > 0 && (
                <Tooltip>
                  <TooltipTrigger
                    type="button"
                    aria-label={`Files skipped: ${parsed.skippedFiles.join(', ')}`}
                    className="flex items-center gap-1 self-start text-[10px] text-amber-700 dark:text-amber-400 shrink-0 border-0 bg-transparent p-0 cursor-default"
                  >
                    <AlertTriangle size={12} className="text-amber-800 dark:text-amber-400 shrink-0" />
                    Files skipped
                  </TooltipTrigger>
                  <TooltipContent side="bottom" align="start" className="max-w-sm">
                    {parsed.skippedFiles.join(', ')}
                  </TooltipContent>
                </Tooltip>
              )}

              {dtoFieldsPreview.length > 0 && (
                <p className="text-[10px] text-muted-foreground">
                  Request Schema: {dtoFieldsPreview.length} field{dtoFieldsPreview.length === 1 ? '' : 's'} will be created
                </p>
              )}
            </div>
          )}

          {hostMismatch && (
            <div className="flex gap-2 rounded-md bg-amber-500/10 border border-amber-500/20 p-3">
              <AlertTriangle size={14} className="text-amber-800 dark:text-amber-400 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-800 dark:text-amber-400 leading-snug">{hostMismatch}</p>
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
