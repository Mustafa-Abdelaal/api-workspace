import { cn } from '@/lib/utils'
import { type ComponentProps } from 'react'
import { playAtCaret, playFocusIgnite, typedCharacter } from '@/lib/sakuga/caret'

/** Input types that hold typed text; a checkbox, a file picker or a date has no caret to float letters off. */
const TEXT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'number'])

function Input({ className, type, dir = 'auto', onInput, onFocus, ...props }: ComponentProps<'input'>) {
  return (
    <input
      type={type}
      dir={dir}
      onInput={(e) => {
        // Each call returns at once unless the anime effects are on at Bold or up; they only read the store.
        if (TEXT_TYPES.has(type ?? 'text')) {
          playAtCaret(e.currentTarget, 'type-key', type === 'password' ? undefined : { char: typedCharacter(e.nativeEvent) })
        }
        onInput?.(e)
      }}
      onFocus={(e) => {
        if (TEXT_TYPES.has(type ?? 'text')) playFocusIgnite(e.currentTarget)
        onFocus?.(e)
      }}
      data-slot="input"
      className={cn(
        'flex h-8 w-full min-w-0 rounded-lg border border-input bg-input/30 px-3 py-1 text-sm text-foreground shadow-xs placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] selection:bg-primary selection:text-primary-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40',
        className,
      )}
      {...props}
    />
  )
}

export { Input }
