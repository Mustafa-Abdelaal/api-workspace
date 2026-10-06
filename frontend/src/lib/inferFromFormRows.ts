import type { FormBodyRow } from '@/types/request'
import type { CreateFieldPayload } from '@/types/field'
import { inferJsonTypes } from './inferJsonTypes'

export function inferFromFormRows(rows: FormBodyRow[]): CreateFieldPayload[] {
  const enabled = rows.filter((r) => r.enabled && r.key.trim() !== '')

  const obj: Record<string, unknown> = {}
  for (const row of enabled) {
    const v = row.value
    if (row.literal) {
      try {
        obj[row.key] = JSON.parse(v)
        continue
      } catch { /* not a valid typed value — infer from the text below */ }
    }
    if (v === 'true') obj[row.key] = true
    else if (v === 'false') obj[row.key] = false
    else if (v !== '' && !isNaN(Number(v))) obj[row.key] = Number(v)
    else obj[row.key] = v
  }

  const { fields } = inferJsonTypes(obj)

  return fields.map((f) => ({
    name: f.key,
    type: f.type,
    required: !f.nullable,
    nullable: f.nullable,
  }))
}
