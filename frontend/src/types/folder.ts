export interface Folder {
  id: string
  project_id: string
  parent_id: string | null
  name: string
  order: number
  created_at: string
  updated_at: string
}

export interface CreateFolderPayload {
  name: string
  parent_id?: string | null
  order?: number
}

export interface UpdateFolderPayload {
  name?: string
  parent_id?: string | null
  order?: number
}
