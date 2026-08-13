import { useState } from 'react'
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
}

export function SaveAsExampleModal({ open, onClose, endpointId, tabId = '', prefill, contractSnapshot }: SaveAsExampleModalProps) {
  const [name, setName] = useState('')
  const lastExecutedRequest = useExecutionStore((s) => s.tabs[tabId]?.lastExecutedRequest ?? null)
  const result = useExecutionStore((s) => s.tabs[tabId]?.response ?? null)
  const { mutate: createExample, isPending } = useCreateExample(endpointId)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) return

    // Use the actual executed request snapshot (resolved variables, injected auth)
    const sourceRequest = prefill?.request ?? lastExecutedRequest

    const requestHeaders: Record<string, string> = {}
    if (sourceRequest?.headers) {
      Object.assign(requestHeaders, sourceRequest.headers)
    }

    let requestBody: Record<string, unknown> | null = null
    if (sourceRequest?.body) {
      try {
        requestBody = JSON.parse(sourceRequest.body) as Record<string, unknown>
      } catch {
        requestBody = null
      }
    }

    let responseBody: Record<string, unknown> | null = null
    const responseSource = prefill?.response.body ?? result?.body
    if (responseSource?.trim()) {
      try {
        responseBody = JSON.parse(responseSource) as Record<string, unknown>
      } catch {
        responseBody = null
      }
    }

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
      <DialogContent className="sm:max-w-sm">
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
              className="h-8 text-xs"
              placeholder="e.g. Happy Path, Validation Error"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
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
