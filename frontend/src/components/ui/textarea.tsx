import { cn } from '@/lib/utils'
import { type ComponentProps } from 'react'

function Textarea({ className, dir = 'auto', ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      dir={dir}
      data-slot="textarea"
      className={cn(
        'flex w-full min-w-0 rounded-lg border border-input bg-input/30 px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground/50 outline-none transition-[border-color,box-shadow] selection:bg-primary selection:text-primary-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
