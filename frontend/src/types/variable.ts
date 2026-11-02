export interface ProjectVariable {
  id: string
  project_id: string
  key: string
  value: string | null
  /** The Secret switch (VAR-SECRET-FLAG): `true` always masked, `false` never masked, `null` or absent not set —
   *  the name decides (`looksSecretLike`). */
  is_secret?: boolean | null
  created_at: string
  updated_at: string
}

/** A variable private to the signed-in user — stored on their account, so it follows
 *  them across the web and desktop builds, and never visible to anyone else. */
export interface GlobalVariable {
  id: string
  key: string
  value: string | null
  /** The Secret switch (VAR-SECRET-FLAG): `true` always masked, `false` never masked, `null` or absent not set —
   *  the name decides (`looksSecretLike`). */
  is_secret?: boolean | null
  created_at: string
  updated_at: string
}

/** The signed-in user's own replacement value for a shared (environment/project)
 *  variable key within one project — private to them, like `GlobalVariable`. */
export interface VariableOverride {
  id: string
  project_id: string
  /** The one environment this override applies to; `null` = every environment of the
   *  project. An environment's own override beats an all-environments one. */
  environment_id: string | null
  key: string
  value: string | null
  /** The Secret switch (VAR-SECRET-FLAG): `true` always masked, `false` never masked, `null` or absent not set —
   *  the name decides (`looksSecretLike`). */
  is_secret?: boolean | null
  created_at: string
  updated_at: string
}

export interface Environment {
  id: string
  project_id: string
  name: string
  /** Selected by the signed-in user (ADR 037 §1). Each account has its own selection per project;
   *  it is not a project-wide flag, so a teammate's switch never changes it. */
  is_active: boolean
  /** The signed-in user's own private local environment (ADR 037 §3), where their personal sync
   *  code pushes. Nobody else ever receives it, so it is never someone else's. */
  is_local: boolean
  /** When the local environment and its private endpoints are deleted: 24 hours after its last
   *  personal push (ADR 037 §4). Null for a shared environment, which never expires. */
  expires_at: string | null
  created_at: string
  updated_at: string
}

export interface EnvironmentVariable {
  id: string
  environment_id: string
  key: string
  value: string | null
  /** The Secret switch (VAR-SECRET-FLAG): `true` always masked, `false` never masked, `null` or absent not set —
   *  the name decides (`looksSecretLike`). */
  is_secret?: boolean | null
  created_at: string
  updated_at: string
}
