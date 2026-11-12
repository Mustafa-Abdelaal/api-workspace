import {
  buildPostmanCollection,
  buildPostmanEnvironments,
  loadPostmanExportSource,
  postmanCollectionFileName,
  postmanEnvironmentFileName,
} from '@/lib/exportPostman'
import type { Project } from '@/types/project'

// Browsers drop downloads started back to back in one task; a short gap lets each one through.
export const DOWNLOAD_GAP_MS = 250

export function saveJsonFile(fileName: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  // Revoking synchronously cancels the download in some browsers; give it a second.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export interface DownloadPostmanExportOptions {
  includeVariableValues?: boolean
  includeCredentialValues?: boolean
}

export async function downloadPostmanExport(
  project: Project,
  options?: DownloadPostmanExportOptions,
): Promise<{ fileName: string; endpointCount: number; environmentNames: string[] }> {
  const source = await loadPostmanExportSource(project)
  const opts = {
    includeVariableValues: options?.includeVariableValues ?? false,
    includeCredentialValues:
      (options?.includeVariableValues ?? false) && (options?.includeCredentialValues ?? false),
  }
  const fileName = postmanCollectionFileName(project.name)
  saveJsonFile(fileName, buildPostmanCollection(source, opts))
  const environments = buildPostmanEnvironments(source, opts)
  for (const environment of environments) {
    await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_GAP_MS))
    saveJsonFile(postmanEnvironmentFileName(environment.name), environment)
  }
  return { fileName, endpointCount: source.endpoints.length, environmentNames: environments.map((e) => e.name) }
}