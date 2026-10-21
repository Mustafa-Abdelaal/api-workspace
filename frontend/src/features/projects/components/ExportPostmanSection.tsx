import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import {
  buildPostmanCollection,
  buildPostmanEnvironments,
  loadPostmanExportSource,
  postmanCollectionFileName,
  postmanEnvironmentFileName,
} from '@/lib/exportPostman'
import type { Project } from '@/types/project'

function saveJsonFile(fileName: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}

// Browsers drop downloads started back to back in one task; a short gap lets each one through.
const DOWNLOAD_GAP_MS = 250

interface ExportPostmanSectionProps {
  project: Project
}

/** Downloads the project as a Postman Collection v2.1 file plus one Postman environment file
 *  per shared environment. Available to every member — it only reads what they can already see. */
export function ExportPostmanSection({ project }: ExportPostmanSectionProps) {
  const [includeVariableValues, setIncludeVariableValues] = useState(false)
  const [includeCredentialValues, setIncludeCredentialValues] = useState(false)

  const exportCollection = useMutation({
    mutationFn: async () => {
      const source = await loadPostmanExportSource(project)
      const options = { includeVariableValues, includeCredentialValues: includeVariableValues && includeCredentialValues }
      const fileName = postmanCollectionFileName(project.name)
      saveJsonFile(fileName, buildPostmanCollection(source, options))
      const environments = buildPostmanEnvironments(source, options)
      for (const environment of environments) {
        await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_GAP_MS))
        saveJsonFile(postmanEnvironmentFileName(environment.name), environment)
      }
      return { fileName, endpointCount: source.endpoints.length, environmentNames: environments.map((e) => e.name) }
    },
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
      <p className="text-xs text-muted-foreground">Export</p>
      <p className="text-[11px] text-muted-foreground">
        Download this project as a Postman Collection v2.1 file (folders, endpoints, examples, auth
        and variables), plus one Postman environment file per environment. Import them together in
        Postman. Your personal overrides are never included.
      </p>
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
            Include variable values
          </Label>
          <p className="text-[10px] text-muted-foreground leading-snug">
            Off: every variable is exported with an empty value. On: each environment file gets
            that environment's values, and a variable with the same value in every environment
            also gets it in the collection. The Base URL is always included, and so is each
            environment's host when the Base URL is a variable such as {'{{apiHost}}'} (without
            any user:password@ unless credentials are included), and a
            credential typed straight into an auth field (a Basic password, an OAuth 2.0 client
            secret).
          </p>
        </div>
      </div>
      <div className="flex items-start gap-2 pl-6">
        <Checkbox
          aria-labelledby="export-include-credentials-label"
          aria-describedby="export-include-credentials-help"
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
            Include credentials too
          </Label>
          <p id="export-include-credentials-help" className="text-[10px] text-muted-foreground leading-snug">
            Needs Include variable values. Off: a variable whose name looks like a credential
            (token, secret, password, passwd, auth, key, credential) stays empty. Either way it's
            marked secret in the environment files, so Postman masks it.
          </p>
        </div>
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
            ? ` and ${result.environmentNames.length} environment file${result.environmentNames.length === 1 ? '' : 's'} (${result.environmentNames.join(', ')}). Your browser may ask to allow several downloads, and the desktop app may ask where to save each file.`
            : '.'}
        </p>
      )}
    </div>
  )
}
