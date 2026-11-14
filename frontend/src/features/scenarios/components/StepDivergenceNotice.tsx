export function StepDivergenceNotice({ fields, disabled, onUpdate }: { fields: string[]; disabled: boolean; onUpdate: () => void }) {
  return (
    <span className="flex items-center gap-2 shrink-0">
      <span className="text-[10px] text-yellow-700 dark:text-yellow-400">{fields.join(', ')}</span>
      <button
        type="button"
        className="text-[10px] text-muted-foreground hover:text-foreground underline underline-offset-2 shrink-0"
        disabled={disabled}
        onClick={onUpdate}
        title="Sets the method, URL and auth from the endpoint. Body, headers, rules and extractions stay."
      >
        Update from endpoint
      </button>
    </span>
  )
}
