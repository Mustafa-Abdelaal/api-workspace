import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { InfoTip } from '@/components/InfoTip'
import { Label } from '@/components/ui/label'
import { downloadPostmanExport } from '@/lib/downloadPostmanExport'
import type { Project } from '@/types/project'

interface ExportPostmanSectionProps {
  project: Project
}

/** Downloads the project as a Postman Collection v2.1 file plus one Postman environment file
 *  per shared environment. Available to every member — it only reads what they can already see. */
export function ExportPostmanSection({ project }: ExportPostmanSectionProps) {
  const [includeVariableValues, setIncludeVariableValues] = useState(false)
  const [includeCredentialValues, setIncludeCredentialValues] = useState(false)
  const [whatIncluded, setWhatIncluded] = useState(false)

  const exportCollection = useMutation({
    mutationFn: () =>
      downloadPostmanExport(project, { includeVariableValues, includeCredentialValues }),
  })

  // Credentials need values; turning values off clears both, so ticking values again never
  // brings credentials back unasked.
  const setValues = (on: boolean) => {
    setIncludeVariableValues(on)
    if (!on) setIncludeCredentialValues(false)
  }
  const busy = exportCollection.isPending
  const result = exportCollection.data

  return (
    <div className="flex flex-col gap-1.5 max-w-sm">
      <div className="flex items-center gap-1">
        <p className="text-xs text-muted-foreground">Export</p>
        <InfoTip label="export">
          Downloads a Postman Collection v2.1 file plus one environment file per environment.
          Import them together in Postman. Your personal overrides are never included. Your
          browser may ask to allow several downloads, and the desktop app may ask where to save
          each file.
        </InfoTip>
      </div>
      <div className="flex items-start gap-2 pt-1">
        <Checkbox
          aria-labelledby="export-include-values-label"
          checked={includeVariableValues}
          onCheckedChange={(v) => setValues(v === true)}
          disabled={busy}
          className="mt-0.5"
        />
        <div className="flex flex-col gap-0.5">
          <Label
            id="export-include-values-label"
            className="text-xs cursor-pointer"
            onClick={() => !busy && setValues(!includeVariableValues)}
          >
            Include values
          </Label>
        </div>
      </div>
      <div className="flex items-start gap-2 pl-6">
        <Checkbox
          aria-labelledby="export-include-credentials-label"
          checked={includeVariableValues && includeCredentialValues}
          onCheckedChange={(v) => setIncludeCredentialValues(v === true)}
          disabled={busy || !includeVariableValues}
          className="mt-0.5"
        />
        <div className="group flex flex-col gap-0.5" data-disabled={!includeVariableValues}>
          <Label
            id="export-include-credentials-label"
            className="text-xs cursor-pointer"
            onClick={() => !busy && includeVariableValues && setIncludeCredentialValues((v) => !v)}
          >
            Include credentials
          </Label>
          <InfoTip label="include credentials">Needs Include values.</InfoTip>
        </div>
      </div>
      <div className="pt-1 border-t border-border">
        <button
          type="button"
          className="flex min-h-6 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          aria-expanded={whatIncluded}
          onClick={() => setWhatIncluded((v) => !v)}
        >
          {whatIncluded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
          What is included?
        </button>
        {whatIncluded && (
          <ul className="mt-1 pl-4 text-xs text-muted-foreground list-disc space-y-1">
            <li>
              Values off: every variable exports empty. On: each environment file gets its values;
              a value identical in every environment also goes in the collection.
            </li>
            <li>
              Always included: the Base URL, each environment&rsquo;s host when the Base URL is a
              variable such as{' {{apiHost}} '}(without user:password@ unless credentials are on).
            </li>
            <li>
              Credentials off: a variable named like a credential (token, secret, password, passwd,
              auth, key, credential) stays empty, as does a token or password typed into an auth
              field, and a saved example shows [redacted] in place of a token, password, cookie or
              key it recorded. Either way a variable is marked secret in the environment files.
            </li>
          </ul>
        )}
      </div>
      <div className="pt-1">
        <Button
          size="sm"
          variant="outline"
          className="h-7 px-3 text-xs gap-1.5"
          onClick={() => exportCollection.mutate()}
          disabled={busy}
        >
          <Download size={12} />
          {busy ? 'Exporting…' : 'Export Postman collection'}
        </Button>
      </div>
      {exportCollection.isError && (
        <p role="alert" className="text-[11px] text-red-700 dark:text-red-400">
          Couldn't load the project to export. Check your connection and try again.
        </p>
      )}
      {exportCollection.isSuccess && result && (
        <p role="status" className="text-[11px] text-muted-foreground">
          Downloaded {result.fileName} ({result.endpointCount} endpoint{result.endpointCount === 1 ? '' : 's'})
          {result.environmentNames.length > 0
            ? ` and ${result.environmentNames.length} environment file${result.environmentNames.length === 1 ? '' : 's'} (${result.environmentNames.join(', ')}).`
            : '.'}
        </p>
      )}
    </div>
  )
}
