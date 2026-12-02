import * as React from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

function AlertDialog({ open, onOpenChange, children }: {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  children: React.ReactNode
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {children}
    </Dialog>
  )
}

function AlertDialogContent({
  className,
  children,
  ...props
}: React.ComponentProps<'div'> & Pick<React.ComponentProps<typeof DialogContent>, 'initialFocus' | 'finalFocus'>) {
  return (
    // Confirmations stay plain: no anime open/close effect, they are a moment to stop and read.
    <DialogContent showCloseButton={false} effects={false} className={cn('sm:max-w-sm', className)} {...props}>
      {children}
    </DialogContent>
  )
}

function AlertDialogHeader({ ...props }: React.ComponentProps<'div'>) {
  return <DialogHeader {...props} />
}

function AlertDialogFooter({ ...props }: React.ComponentProps<'div'>) {
  return <DialogFooter {...props} />
}

function AlertDialogTitle({ ...props }: React.ComponentProps<'h2'>) {
  return <DialogTitle {...props} />
}

function AlertDialogDescription({ ...props }: React.ComponentProps<'p'>) {
  return <DialogDescription {...props} />
}

function AlertDialogAction({ className, onClick, children, ...props }: React.ComponentProps<'button'>) {
  return (
    <Button
      className={cn('h-8 text-xs', className)}
      onClick={onClick}
      {...props}
    >
      {children}
    </Button>
  )
}

function AlertDialogCancel({ className, onClick, children, ...props }: React.ComponentProps<'button'>) {
  return (
    <Button
      variant="outline"
      className={cn('h-8 text-xs', className)}
      onClick={onClick}
      {...props}
    >
      {children}
    </Button>
  )
}

export {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
}
