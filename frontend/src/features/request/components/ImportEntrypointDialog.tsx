import { useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { describeSkippedFiles, isJsonFileName } from '@/lib/importFileErrors'
import { playEffect } from '@/lib/sakuga'

interface ImportEntrypointDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onFileSelected: (files: File[]) => void
}

export function ImportEntrypointDialog({ open, onOpenChange, onFileSelected }: ImportEntrypointDialogProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [skippedNames, setSkippedNames] = useState<string[]>([])

  function close(next: boolean) {
    if (!next) setSkippedNames([])
    onOpenChange(next)
  }

  // Hand over the .json files and say which others were left out. With no .json file the dialog stays open and
  // names the skipped files; with some, the importer opens and a toast names the rest.
  function acceptFiles(all: File[]) {
    const files = all.filter((f) => isJsonFileName(f.name))
    const skipped = all.filter((f) => !isJsonFileName(f.name)).map((f) => f.name)
    if (!files.length) {
      setSkippedNames(skipped)
      return
    }
    if (skipped.length) toast.warning(describeSkippedFiles(skipped))
    close(false)
    onFileSelected(files)
  }

  function handleBrowse() {
    fileInputRef.current?.click()
  }

  function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (!e.target.files?.length) return
    const all = Array.from(e.target.files)
    e.target.value = ''
    acceptFiles(all)
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    e.stopPropagation()
    setDragging(true)
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    e.stopPropagation()
    setDragging(false)
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    e.stopPropagation()
    setDragging(false)
    const dropped = Array.from(e.dataTransfer.files)
    // The zone takes the file in: only a drop it accepts, not one that names the files it left out.
    if (dropped.some((f) => isJsonFileName(f.name))) void playEffect(e.currentTarget, 'file-drop')
    acceptFiles(dropped)
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold">Import a Collection or OpenAPI File</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Supports Postman Collection v2.0 and v2.1 with any environment and globals files, which
            never overwrite existing endpoints or values (into a synced project a collection enriches its synced endpoints instead), and OpenAPI 3.x JSON documents, which update
            the endpoints an earlier import created.
          </DialogDescription>
        </DialogHeader>

        <div
          role="region"
          aria-label="Drop zone"
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`mt-2 flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-6 py-10 transition-colors ${
            dragging
              ? 'border-primary bg-primary/5'
              : 'border-border'
          }`}
        >
          <Upload size={24} className="text-muted-foreground" />
          <p className="text-sm text-muted-foreground text-center">
            Drop a <span className="font-mono text-xs">.json</span> file here
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-7 px-3 text-xs"
            onClick={handleBrowse}
            aria-label="Browse files"
          >
            Browse files
          </Button>
        </div>

        {skippedNames.length > 0 && (
          <p role="alert" className="text-xs text-red-700 dark:text-red-400">
            {describeSkippedFiles(skippedNames)}
          </p>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          multiple
          className="hidden"
          aria-hidden="true"
          onChange={handleFileInputChange}
        />

        <div className="flex justify-end pt-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-3 text-xs"
            onClick={() => close(false)}
          >
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
