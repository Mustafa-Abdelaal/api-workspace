export type FieldType =
  | 'string'
  | 'integer'
  | 'number'
  | 'boolean'
  | 'array'
  | 'object'
  | 'enum'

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
