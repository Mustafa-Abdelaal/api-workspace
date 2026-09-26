import * as React from "react"
import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox"

import { cn } from "@/lib/utils"
import { suppressHiddenNativeInput } from "@/lib/suppressHiddenNativeInput"
import { useMergedRef } from "@/hooks/useMergedRef"
import { CheckIcon, MinusIcon } from "lucide-react"

function Checkbox({ className, inputRef, indeterminate, ...props }: CheckboxPrimitive.Root.Props) {
  // Claims the hidden native input via `inputRef` to suppress it from the a11y
  // tree — merged with any caller-supplied `inputRef` so a future consumer of
  // this prop doesn't silently disable the suppression.
  const hiddenInputRef = React.useRef<HTMLInputElement>(null)
  React.useLayoutEffect(() => {
    suppressHiddenNativeInput(hiddenInputRef.current)
  })
  const mergedInputRef = useMergedRef(hiddenInputRef, inputRef)

  return (
    <CheckboxPrimitive.Root
      inputRef={mergedInputRef}
      indeterminate={indeterminate}
      data-slot="checkbox"
      className={cn(
        "peer relative flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input transition-colors outline-none group-has-disabled/field:opacity-50 after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring data-disabled:cursor-not-allowed data-disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 aria-invalid:aria-checked:border-primary dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground dark:data-checked:bg-primary data-indeterminate:border-primary data-indeterminate:bg-primary data-indeterminate:text-primary-foreground dark:data-indeterminate:bg-primary",
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current transition-none [&>svg]:size-3.5"
      >
        {indeterminate ? <MinusIcon /> : <CheckIcon />}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
