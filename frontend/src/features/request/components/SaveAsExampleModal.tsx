import { useState } from 'react'
import { useUIStore } from '@/lib/store'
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

interface SaveAsExampleModalProps {
  open: boolean
  onClose: () => void
  endpointId: string
  tabId?: string
  prefill?: { request: ExecutionRequest; response: ExecutionResponse }
}

export function SaveAsExampleModal({ open, onClose, endpointId, tabId = '', prefill }: SaveAsExampleModalProps) {
  const [name, setName] = useState('')
  const draft = useUIStore((s) => s.requestDrafts[tabId])
  const result = useExecutionStore((s) => s.tabs[tabId]?.response ?? null)
  const { mutate: createExample, isPending } = useCreateExample(endpointId)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) return

    const requestHeaders: Record<string, string> = {}
    if (prefill) {
      Object.assign(requestHeaders, prefill.request.headers)
    } else if (draft) {
      for (const h of draft.headers) {
        if (h.enabled && h.key.trim()) {
          requestHeaders[h.key.trim()] = h.value
        }
      }
    }

    let requestBody: Record<string, unknown> | null = null
    if (prefill) {
      if (prefill.request.body) {
        try {
          requestBody = JSON.parse(prefill.request.body) as Record<string, unknown>
        } catch {
          requestBody = null
        }
      }
    } else if (draft?.body.trim()) {
      try {
        requestBody = JSON.parse(draft.body) as Record<string, unknown>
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
        request_headers: Object.keys(requestHeaders).length ? requestHeaders : null,
        request_query_params: null,
        request_body: requestBody,
        response_status_code: responseStatus,
        response_body: responseBody,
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
