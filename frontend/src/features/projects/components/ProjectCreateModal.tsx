import { useEffect, useRef, useState } from 'react'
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
import { useCreateProject } from '@/features/projects/queries/useProjectMutations'
import type { Project } from '@/types/project'

interface ProjectCreateModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (project: Project) => void
}

export function ProjectCreateModal({ open, onOpenChange, onCreated }: ProjectCreateModalProps) {
  const [name, setName] = useState('')
  const nameInputRef = useRef<HTMLInputElement>(null)
  const createProject = useCreateProject()

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setName('')
      createProject.reset()
    }
    // stable mutation ref — safe to omit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const errorMessage = createProject.isError
    ? createProject.error instanceof ApiError
      ? (createProject.error.payload.errors?.name?.[0] ?? createProject.error.payload.message)
      : 'Failed to create project'
    : null

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return

    createProject.mutate(
      { name: trimmed },
      {
        onSuccess: (project) => {
          onCreated(project)
          onOpenChange(false)
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm" initialFocus={nameInputRef}>
        <DialogHeader>
          <DialogTitle className="text-sm font-medium">New Project</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 pt-1">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="project-name" className="text-xs text-muted-foreground">
              Project name
            </Label>
            <Input
              id="project-name"
              ref={nameInputRef}
              className="h-8 text-xs"
              placeholder="Storefront API"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={createProject.isPending}
            />
          </div>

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
              disabled={createProject.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              className="h-7 text-xs"
              disabled={createProject.isPending || !name.trim()}
            >
              {createProject.isPending ? 'Creating…' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
