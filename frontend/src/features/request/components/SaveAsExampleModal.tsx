import { useRef, useState } from 'react'
import { useExecutionStore } from '@/stores/executionStore'
import { useCreateExample } from '@/features/examples/queries/useExampleMutations'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { redactSharedRequest, redactSharedResponseHeaders } from '@/lib/headerDedupe'
import { maskEchoedValues, maskRetypedBodyFields, redactSharedRequestBody, redactSharedResponseBody, sentCredentialValues } from '@/lib/scenarioRunRedaction'
import type { ExecutionRequest, ExecutionResponse } from '@/types/execution'
import type { ExampleContractSnapshot } from '@/types/example'

interface SaveAsExampleModalProps {
  open: boolean
  onClose: () => void
  endpointId: string
  tabId?: string
  prefill?: { request: ExecutionRequest; response: ExecutionResponse }
  /** Phase 6.2 P2-7 — the endpoint's DTO/Resource field set *at capture time*, built by
   * the caller (already has the DTO/Resource queries warm for this tab). `undefined` when
   * the caller has no live contract context (e.g. the History-triggered mount) — no
   * snapshot is sent in that case, matching "informational, never blocking or required." */
  contractSnapshot?: ExampleContractSnapshot
  /** The credential header/query names the endpoint's auth injects (`authInjectionKeys`,
   *  as `useExecuteRequest` returns them) — masked, with `Authorization`, before the request
   *  is stored, since every project member can read an Example. Also passed for a History
   *  prefill: entries recorded before API keys were masked in History still hold them. */
  credentialKeys?: { headers: string[]; query: string[] }
  /** A History tab that has sent its own request: the body of the recording it was opened from. Each
   *  field the recording held as `[redacted]` stays masked in the Example, whatever the user typed over
   *  it and whatever its name or length, and the typed value is masked where the response echoes it
   *  (SEC-03) — as in the History row that Send saved. */
  recordedBody?: string | null
}

export function SaveAsExampleModal({ open, onClose, endpointId, tabId = '', prefill, contractSnapshot, credentialKeys, recordedBody = null }: SaveAsExampleModalProps) {
  const [name, setName] = useState('')
  const nameInputRef = useRef<HTMLInputElement>(null)
  const lastExecutedRequest = useExecutionStore((s) => s.tabs[tabId]?.lastExecutedRequest ?? null)
  const sentCredentialKeys = useExecutionStore((s) => s.tabs[tabId]?.lastExecutedCredentialKeys ?? null)
  const sentBodySecrets = useExecutionStore((s) => s.tabs[tabId]?.lastExecutedBodySecrets ?? null)
  const result = useExecutionStore((s) => s.tabs[tabId]?.response ?? null)
  const { mutate: createExample, isPending } = useCreateExample(endpointId)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) return

    // Use the actual executed request snapshot (resolved variables, injected auth), with
    // credentials masked — an Example is shared with the whole project.
    // A sent request is masked with the keys its Send used, which may differ from the
    // current Auth tab (switched after sending, unsaved).
    const executedRequest = prefill?.request ?? lastExecutedRequest
    const maskKeys = (!prefill?.request && sentCredentialKeys) || credentialKeys || { headers: [], query: [] }
    const sourceRequest = executedRequest ? redactSharedRequest(executedRequest, maskKeys) : null

    const requestHeaders: Record<string, string> = {}
    if (sourceRequest?.headers) {
      Object.assign(requestHeaders, sourceRequest.headers)
    }

    // The body's credential fields (`password`…) and credential-named variables' values are masked
    // too (HIST-MASK-REQ); a History prefill was masked when it was recorded, which repeats harmlessly.
    // A History tab's Send also keeps masked each body field its recording masked (SEC-03).
    const retyped = maskRetypedBodyFields(prefill?.request ? null : recordedBody, sourceRequest?.body ?? null)
    const bodySecrets = [
      ...(!prefill?.request ? sentBodySecrets ?? [] : []),
      ...(executedRequest ? sentCredentialValues(executedRequest, maskKeys) : []),
      ...retyped.replaced,
    ]
    const sharedRequestBody = redactSharedRequestBody(retyped.body, bodySecrets)
    let requestBody: Record<string, unknown> | null = null
    if (sharedRequestBody) {
      try {
        requestBody = JSON.parse(sharedRequestBody) as Record<string, unknown>
      } catch {
        requestBody = null
      }
    }

    // A JSON body is kept as JSON; any other body (text, CSV, HTML) as text (UX-examples-text-headers).
    // Its token fields and any credential the request sent are masked first (HIST-MASK), like the
    // headers below: a login's example would otherwise keep the access token, and export it.
    let responseBody: Record<string, unknown> | null = null
    let responseBodyText: string | null = null
    const receivedBody = prefill?.response.body ?? result?.body
    const responseSource = receivedBody
      ? redactSharedResponseBody(maskEchoedValues(receivedBody, retyped.replaced), bodySecrets)
      : receivedBody
    if (responseSource?.trim()) {
      try {
        const parsed: unknown = JSON.parse(responseSource)
        if (parsed !== null && typeof parsed === 'object') responseBody = parsed as Record<string, unknown>
      } catch {
        // Not JSON — saved as text below.
      }
      if (responseBody === null) responseBodyText = responseSource
    }
    // Credentials in the response (a refreshed token, a session cookie, an echoed API key) are
    // masked like the request's: every project member can read the example, and an export writes it.
    const responseHeaders = redactSharedResponseHeaders(prefill?.response.headers ?? result?.headers ?? {}, maskKeys.headers)

    const responseStatus = prefill
      ? (prefill.response.status > 0 ? prefill.response.status : null)
      : (result && result.status > 0 ? result.status : null)

    createExample(
      {
        name: trimmedName,
        request_method: sourceRequest?.method ?? null,
        request_url: sourceRequest?.url ?? null,
        request_headers: Object.keys(requestHeaders).length ? requestHeaders : null,
        request_query_params: null,
        request_body: requestBody,
        response_status_code: responseStatus,
        response_body: responseBody,
        response_headers: Object.keys(responseHeaders).length ? responseHeaders : null,
        response_body_text: responseBodyText,
        contract_snapshot: contractSnapshot ?? null,
      },
      {
        onSuccess: () => {
          setName('')
          onClose()
        },
      },
    )
  }

  function handleOpenChange(isOpen: boolean) {
    if (!isOpen) {
      setName('')
      onClose()
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-sm" initialFocus={nameInputRef}>
        <DialogHeader>
          <DialogTitle className="text-sm">Save as Example</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="example-name" className="text-xs">
              Example name
            </Label>
            <Input
              id="example-name"
              ref={nameInputRef}
              className="h-8 text-xs"
              placeholder="e.g. Happy Path, Validation Error"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-3 text-xs"
              onClick={onClose}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              className="h-7 px-3 text-xs"
              disabled={!name.trim() || isPending}
              aria-label="Save example"
            >
              {isPending ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
