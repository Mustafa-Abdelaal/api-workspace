import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import {
  buildPostmanCollection,
  loadPostmanExportSource,
  postmanCollectionFileName,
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

interface ExportPostmanSectionProps {
  project: Project
}

/** Downloads the project as a Postman Collection v2.1 file. Available to every member —
 *  it only reads what they can already see. */
export function ExportPostmanSection({ project }: ExportPostmanSectionProps) {
  const [includeVariableValues, setIncludeVariableValues] = useState(false)

  const exportCollection = useMutation({
    mutationFn: async () => {
      const source = await loadPostmanExportSource(project)
      const fileName = postmanCollectionFileName(project.name)
      saveJsonFile(fileName, buildPostmanCollection(source, { includeVariableValues }))
      return { fileName, endpointCount: source.endpoints.length }
    },
  })

  return (
    <div className="flex flex-col gap-1.5 max-w-sm">
      <p className="text-xs text-muted-foreground">Export</p>
      <p className="text-[11px] text-muted-foreground">
        Download this project as a Postman Collection v2.1 file: folders, endpoints, examples, auth
        and variables. Environment variables go in by name only, never with their values.
      </p>
      <div className="flex items-start gap-2 pt-1">
        <Checkbox
          aria-labelledby="export-include-values-label"
          checked={includeVariableValues}
          onCheckedChange={(v) => setIncludeVariableValues(v === true)}
          disabled={exportCollection.isPending}
          className="mt-0.5"
        />
        <div className="flex flex-col gap-0.5">
          <Label
            id="export-include-values-label"
            className="text-xs cursor-pointer"
            onClick={() => !exportCollection.isPending && setIncludeVariableValues((v) => !v)}
          >
            Include variable values
          </Label>
          <p className="text-[10px] text-muted-foreground leading-snug">
            Off: project variables are exported with empty values, so tokens and keys stay out
            of the file. Environment variables are always empty. The Base URL is always included,
            and so is a credential typed straight into an auth field (a Basic password, an OAuth
            2.0 client secret).
          </p>
        </div>
      </div>
      <div className="pt-1">
        <Button
          size="sm"
          variant="outline"
          className="h-7 px-3 text-xs gap-1.5"
          onClick={() => exportCollection.mutate()}
          disabled={exportCollection.isPending}
        >
          <Download size={12} />
          {exportCollection.isPending ? 'Exporting…' : 'Export Postman collection'}
        </Button>
      </div>
      {exportCollection.isError && (
        <p role="alert" className="text-[11px] text-red-700 dark:text-red-400">
          Couldn't load the project to export. Check your connection and try again.
        </p>
      )}
      {exportCollection.isSuccess && (
        <p role="status" className="text-[11px] text-muted-foreground">
          Downloaded {exportCollection.data.fileName} ({exportCollection.data.endpointCount} endpoint
          {exportCollection.data.endpointCount === 1 ? '' : 's'}).
        </p>
      )}
    </div>
  )
}
