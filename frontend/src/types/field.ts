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
  fieldable_type: 'dto' | 'resource'
  name: string
  type: FieldType
  required: boolean
  nullable: boolean
  default_value: string | null
  example: string | null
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
  enum_values?: string[] | null
  resource_id?: string | null
}
