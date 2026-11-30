import { useSyncExternalStore } from 'react'

/**
 * The files picked for Form-data File rows, by row id. A file is picked per send and never saved
 * (owner decision, UX-file-upload-body): it is held here in memory, not in Zustand, a draft, History
 * or the saved endpoint, so a reload or another machine finds the row empty — "Choose the file again".
 */
const files = new Map<string, File>()
const listeners = new Set<() => void>()

function notify(): void {
  listeners.forEach((listener) => listener())
}

export function setPickedFile(rowId: string, file: File | null): void {
  if (file) files.set(rowId, file)
  else files.delete(rowId)
  notify()
}

export function getPickedFile(rowId: string): File | undefined {
  return files.get(rowId)
}

/** The file picked for a row, re-rendering when it changes. */
export function usePickedFile(rowId: string): File | undefined {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => files.get(rowId),
  )
}

/** Forgets every picked file (tests). */
export function clearPickedFiles(): void {
  files.clear()
  notify()
}

/** "12 KB" / "3.4 MB": a file's size as the row shows it. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** The largest file the proxy takes (`ProxyRequestDTO::MAX_FILE_KB`), in bytes. */
export const MAX_UPLOAD_FILE_BYTES = 10 * 1024 * 1024
/** The largest total of all files in one send (`ProxyRequestDTO::MAX_TOTAL_BYTES`), in bytes. */
export const MAX_UPLOAD_TOTAL_BYTES = 20 * 1024 * 1024
