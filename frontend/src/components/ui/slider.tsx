import { Slider as SliderPrimitive } from "@base-ui/react/slider"

import { cn } from "@/lib/utils"

interface SliderProps {
  value: number
  onValueChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  "aria-label"?: string
  getAriaValueText?: (value: number) => string
  className?: string
}

function Slider({
  value,
  onValueChange,
  min,
  max,
  step,
  disabled,
  "aria-label": ariaLabel,
  getAriaValueText,
  className,
}: SliderProps) {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      value={value}
      onValueChange={disabled ? undefined : onValueChange}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      className={cn("relative flex w-full touch-none select-none items-center", className)}
    >
      <SliderPrimitive.Control className="relative flex w-full items-center data-disabled:cursor-not-allowed data-disabled:opacity-50">
        <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-muted">
          <SliderPrimitive.Indicator className="absolute inset-y-0 left-0 bg-primary" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          data-slot="slider-thumb"
          aria-label={ariaLabel}
          getAriaValueText={
            getAriaValueText ? (_formattedValue, thumbValue) => getAriaValueText(thumbValue) : undefined
          }
          className={cn(
            "size-4 shrink-0 rounded-full border border-primary bg-background outline-none transition-colors",
            "after:absolute after:-inset-2",
            "has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring",
          )}
        />
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }