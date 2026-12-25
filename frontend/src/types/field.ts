export type FieldType =
  | 'string'
  | 'integer'
  | 'number'
  | 'boolean'
  | 'array'
  | 'object'
  | 'enum'

/** One shape a value may have. A null `type` is any value; `fields` are the object's own fields (for an
 *  `array`, its items'), and null `fields` leave the content unchecked. */
export interface FieldShape {
  type: FieldType | null
  nullable: boolean
  enum_values: string[] | null
  fields: NestedFieldShape[] | null
  /** For an `array` without `fields`: the shapes one item may have. Absent when the document leaves items untyped. */
  item_shapes?: FieldShape[]
}

export interface NestedFieldShape extends FieldShape {
  name: string
  required: boolean
  alternatives?: FieldShape[]
}

/** `items: true` marks another shape for one item of the list, not for the list itself. */
export interface FieldAlternative extends FieldShape {
  items?: boolean
}

export interface Field {
  id: string
  fieldable_id: string
  fieldable_type: 'dto' | 'resource' | 'endpoint'
  name: string
  type: FieldType
  required: boolean
  nullable: boolean
  default_value: string | null
  example: string | null
  /** Free text; an OpenAPI import fills it with the schema's description and readable
   *  constraints (`format: date · max 255`). */
  description: string | null
  enum_values: string[] | null
  /** One label or null per `enum_values` entry, same order (`Paid` for `2`). Read-only: an OpenAPI
   *  import reads them from `x-enum-descriptions`/`x-enum-varnames`; the field API never sets them. */
  enum_labels: (string | null)[] | null
  /** The plausible value an OpenAPI import made up (from the format, name and constraints) when the
   *  document gives no example or default, as text. Read-only: the field API never sets it. */
  sample_value: string | null
  /** The other shapes the value may have (`oneOf`/`anyOf`, or a `type` list), besides the one the
   *  other keys describe. Read-only: only an OpenAPI import sets it. */
  alternatives: FieldAlternative[] | null
  resource_id: string | null
  created_at: string
  updated_at: string
}

export interface CreateFieldPayload {
  name: string
  type: FieldType
  required?: boolean
  nullable?: boolean
  default_value?: string | null
  example?: string | null
  description?: string | null
  enum_values?: string[] | null
  resource_id?: string | null
}

export interface UpdateFieldPayload {
  name?: string
  type?: FieldType
  required?: boolean
  nullable?: boolean
  default_value?: string | null
  example?: string | null
  description?: string | null
  enum_values?: string[] | null
  resource_id?: string | null
}
