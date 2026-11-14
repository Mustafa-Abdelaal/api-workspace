import { locateJsonError } from '@/lib/jsonError'

/** Whether a file name ends in `.json`, in any letter case (`Collection.JSON` counts). */
export function isJsonFileName(name: string): boolean {
  return name.toLowerCase().endsWith('.json')
}

/** Text for a file that is not valid JSON: names the file and, when the engine says where, the line and column. */
export function describeJsonParseFailure(fileName: string, source: string, err: unknown): string {
  const where = locateJsonError(source, err)
  return where
    ? `${fileName} isn't valid JSON (line ${where.line}, column ${where.column}).`
    : `${fileName} isn't valid JSON.`
}

/** Text for files that were left out because they are not `.json` files. */
export function describeSkippedFiles(names: string[]): string {
  if (names.length === 1) return `${names[0]} was skipped: only .json files can be imported.`
  return `${names.join(', ')} were skipped: only .json files can be imported.`
}
