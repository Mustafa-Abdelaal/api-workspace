const VARIABLE = /\{\{[^{}]+\}\}/

/** Whether a value holds a `{{variable}}`, which can only be checked once it is resolved. */
export function holdsVariable(value: string): boolean {
  return VARIABLE.test(value)
}

/** Whether a value sent for an enum field is outside its allowed values: not empty, not one of
 *  them and not a `{{variable}}`. The Form only warns about it — it is still sent as typed. */
export function isOffEnumValue(value: string, allowed: string[]): boolean {
  return value !== '' && !allowed.includes(value) && !holdsVariable(value)
}

/** An allowed value as people read it: `Paid (2)` when the contract labels it, else the value. */
export function enumValueLabel(value: string, values: string[] | null, labels: (string | null)[] | null): string {
  const label = labels?.[values?.indexOf(value) ?? -1]
  return label && label !== value ? `${label} (${value})` : value
}
