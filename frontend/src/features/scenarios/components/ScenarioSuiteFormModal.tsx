import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { ApiError } from '@/lib/api'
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
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { HTTP_METHODS } from '@/lib/constants'
import {
  useCreateScenarioSuite,
  useUpdateScenarioSuite,
} from '@/features/scenarios/queries/useScenarioSuiteMutations'
import type { HttpMethod } from '@/types/endpoint'
import type { ScenarioSuite, ScenarioStepPayload } from '@/types/scenario'

interface ScenarioSuiteFormModalProps {
  projectId: string
  /** Undefined = create mode; provided = edit mode. */
  suite?: ScenarioSuite
  open: boolean
  onOpenChange: (open: boolean) => void
}

interface StepDraft {
  key: string
  label: string
  method: HttpMethod
  url: string
  headersText: string
  bodyText: string
}

interface FormState {
  name: string
  description: string
  thread_count: string
  delay_ms: string
  steps: StepDraft[]
}

function newStepDraft(): StepDraft {
  return { key: crypto.randomUUID(), label: '', method: 'GET', url: '', headersText: '', bodyText: '' }
}

function defaultForm(suite?: ScenarioSuite): FormState {
  return {
    name: suite?.name ?? '',
    description: suite?.description ?? '',
    thread_count: String(suite?.thread_count ?? 1),
    delay_ms: String(suite?.delay_ms ?? 0),
    steps: (suite?.steps ?? []).map((step) => ({
      key: step.id,
      label: step.label,
      method: step.method,
      url: step.url,
      headersText: step.headers ? JSON.stringify(step.headers, null, 2) : '',
      bodyText: step.body ? JSON.stringify(step.body, null, 2) : '',
    })),
  }
}

export function ScenarioSuiteFormModal({
  projectId,
  suite,
  open,
  onOpenChange,
}: ScenarioSuiteFormModalProps) {
  const isEditMode = !!suite
  const [form, setForm] = useState<FormState>(() => defaultForm(suite))
  const [stepParseError, setStepParseError] = useState<string | null>(null)

  const createSuite = useCreateScenarioSuite(projectId)
  const updateSuite = useUpdateScenarioSuite(projectId)

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm(defaultForm(suite))
      setStepParseError(null)
      createSuite.reset()
      updateSuite.reset()
    }
    // stable mutation refs — safe to omit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, suite])

  const mutation = isEditMode ? updateSuite : createSuite

  const errorMessage = mutation.isError
    ? mutation.error instanceof ApiError
      ? (mutation.error.payload.errors?.name?.[0] ?? mutation.error.payload.message)
      : 'An unexpected error occurred'
    : null

  function updateStep(key: string, patch: Partial<StepDraft>) {
    setForm((s) => ({ ...s, steps: s.steps.map((step) => (step.key === key ? { ...step, ...patch } : step)) }))
  }

  function addStep() {
    setForm((s) => ({ ...s, steps: [...s.steps, newStepDraft()] }))
  }

  function removeStep(key: string) {
    setForm((s) => ({ ...s, steps: s.steps.filter((step) => step.key !== key) }))
  }

  function parseJsonField(text: string, label: string): Record<string, unknown> | null | undefined {
    if (!text.trim()) return null
    try {
      const parsed: unknown = JSON.parse(text)
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error(`${label} must be a JSON object`)
      }
      return parsed as Record<string, unknown>
    } catch {
      return undefined
    }
  }

  function parseHeadersField(text: string): Record<string, string> | null | undefined {
    const parsed = parseJsonField(text, 'Headers')
    if (parsed === undefined || parsed === null) return parsed
    return Object.values(parsed).every((v) => typeof v === 'string')
      ? (parsed as Record<string, string>)
      : undefined
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setStepParseError(null)
    const trimmedName = form.name.trim()
    if (!trimmedName) return

    const steps: ScenarioStepPayload[] = []
    for (const [index, step] of form.steps.entries()) {
      const headers = parseHeadersField(step.headersText)
      if (headers === undefined) {
        setStepParseError(`Step ${index + 1} ("${step.label || 'untitled'}"): headers must be a JSON object of string values.`)
        return
      }
      const body = parseJsonField(step.bodyText, 'Body')
      if (body === undefined) {
        setStepParseError(`Step ${index + 1} ("${step.label || 'untitled'}"): body must be valid JSON.`)
        return
      }
      steps.push({
        label: step.label.trim(),
        method: step.method,
        url: step.url.trim(),
        headers,
        body,
        sort_order: index,
      })
    }

    const payload = {
      name: trimmedName,
      description: form.description.trim() || null,
      thread_count: Number(form.thread_count) || 1,
      delay_ms: Number(form.delay_ms) || 0,
      steps,
    }

    if (isEditMode && suite) {
      updateSuite.mutate({ id: suite.id, payload }, { onSuccess: () => onOpenChange(false) })
    } else {
      createSuite.mutate(payload, { onSuccess: () => onOpenChange(false) })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-sm font-medium">
            {isEditMode ? 'Edit Scenario Suite' : 'New Scenario Suite'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 pt-1">
          <div className="flex gap-2 items-end">
            <div className="flex flex-col gap-1.5 flex-1">
              <Label htmlFor="suite-name" className="text-xs text-muted-foreground">
                Suite name
              </Label>
              <Input
                id="suite-name"
                className="h-8 text-xs"
                placeholder="Coupon Race"
                value={form.name}
                onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
                disabled={mutation.isPending}
              />
            </div>
            <div className="flex flex-col gap-1.5 flex-1">
              <Label htmlFor="suite-description" className="text-xs text-muted-foreground">
                Description <span className="text-muted-foreground/60">(optional)</span>
              </Label>
              <Input
                id="suite-description"
                className="h-8 text-xs"
                placeholder="Tests duplicate coupon redemption"
                value={form.description}
                onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
                disabled={mutation.isPending}
              />
            </div>
          </div>

          <div className="flex gap-2">
            <div className="flex flex-col gap-1.5 w-32">
              <Label htmlFor="suite-thread-count" className="text-xs text-muted-foreground">
                Thread count
              </Label>
              <Input
                id="suite-thread-count"
                type="number"
                min={1}
                max={50}
                className="h-8 text-xs"
                value={form.thread_count}
                onChange={(e) => setForm((s) => ({ ...s, thread_count: e.target.value }))}
                disabled={mutation.isPending}
              />
            </div>
            <div className="flex flex-col gap-1.5 w-32">
              <Label htmlFor="suite-delay-ms" className="text-xs text-muted-foreground">
                Delay (ms)
              </Label>
              <Input
                id="suite-delay-ms"
                type="number"
                min={0}
                className="h-8 text-xs"
                value={form.delay_ms}
                onChange={(e) => setForm((s) => ({ ...s, delay_ms: e.target.value }))}
                disabled={mutation.isPending}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
                Steps
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={addStep}
                disabled={mutation.isPending}
              >
                <Plus size={12} className="mr-1" />
                Add step
              </Button>
            </div>

            {form.steps.length === 0 && (
              <p className="text-xs text-muted-foreground/60">No steps yet — add at least one request to run.</p>
            )}

            {form.steps.map((step, index) => (
              <div key={step.key} className="flex flex-col gap-2 p-2 rounded-sm border border-border/50">
                <div className="flex gap-2 items-center">
                  <span className="text-[10px] text-muted-foreground/60 w-4 shrink-0">{index + 1}</span>
                  <Input
                    className="h-7 text-xs flex-1"
                    placeholder="Label"
                    value={step.label}
                    onChange={(e) => updateStep(step.key, { label: e.target.value })}
                    disabled={mutation.isPending}
                  />
                  <Select
                    value={step.method}
                    onValueChange={(v) => updateStep(step.key, { method: v as HttpMethod })}
                  >
                    <SelectTrigger size="sm" className="h-7 w-24 text-xs font-mono" aria-label={`Step ${index + 1} method`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {HTTP_METHODS.map((m) => (
                        <SelectItem key={m} value={m} className="text-xs font-mono">
                          {m}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    className="h-7 text-xs font-mono flex-[2]"
                    placeholder="https://api.example.com/path"
                    value={step.url}
                    onChange={(e) => updateStep(step.key, { url: e.target.value })}
                    disabled={mutation.isPending}
                  />
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-red-400 p-0.5 rounded-sm shrink-0"
                    onClick={() => removeStep(step.key)}
                    aria-label={`Remove step ${index + 1}`}
                    disabled={mutation.isPending}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
                <div className="flex gap-2">
                  <div className="flex flex-col gap-1 flex-1">
                    <Label className="text-[10px] text-muted-foreground/60">Headers (JSON, optional)</Label>
                    <Textarea
                      className="h-14 text-xs font-mono resize-none"
                      placeholder={'{ "Content-Type": "application/json" }'}
                      value={step.headersText}
                      onChange={(e) => updateStep(step.key, { headersText: e.target.value })}
                      disabled={mutation.isPending}
                    />
                  </div>
                  <div className="flex flex-col gap-1 flex-1">
                    <Label className="text-[10px] text-muted-foreground/60">Body (JSON, optional)</Label>
                    <Textarea
                      className="h-14 text-xs font-mono resize-none"
                      placeholder={'{ "code": "SAVE10" }'}
                      value={step.bodyText}
                      onChange={(e) => updateStep(step.key, { bodyText: e.target.value })}
                      disabled={mutation.isPending}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {stepParseError && (
            <p className="text-xs text-red-600 dark:text-red-400 leading-tight" role="alert">
              {stepParseError}
            </p>
          )}
          {errorMessage && (
            <p className="text-xs text-red-600 dark:text-red-400 leading-tight" role="alert">
              {errorMessage}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={() => onOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              className="h-7 text-xs"
              disabled={mutation.isPending || !form.name.trim()}
            >
              {mutation.isPending ? 'Saving…' : isEditMode ? 'Save' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
