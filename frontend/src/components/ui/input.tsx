import { cn } from '@/lib/utils'
import { type ComponentProps } from 'react'

function Input({ className, type, dir = 'auto', ...props }: ComponentProps<'input'>) {
  return (
    <input
      type={type}
      dir={dir}
      data-slot="input"
      className={cn(
        'flex h-8 w-full min-w-0 rounded-lg border border-input bg-input/30 px-3 py-1 text-sm text-foreground shadow-xs placeholder:text-muted-foreground/50 outline-none transition-[border-color,box-shadow] selection:bg-primary selection:text-primary-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40',
        className,
      )}
      {...props}
    />
  )
}

export { Input }
