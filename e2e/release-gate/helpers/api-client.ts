/**
 * Direct API client for test data setup.
 *
 * Bypasses the UI to create deterministic fixtures quickly. All functions
 * throw on unexpected HTTP errors so test failures are immediately obvious.
 *
 * Never import framework-specific helpers here — this file must be usable in
 * plain Node context (fixture setup, beforeAll hooks, etc.).
 */

const API_BASE = process.env.API_BASE_URL ?? 'http://localhost:8010/api';

// ── Shared types ──────────────────────────────────────────────────────────────

export interface TestUser {
  id: string;
  name: string;
  email: string;
  token: string;
}

export interface TestProject {
  id: string;
  name: string;
  created_by: string;
  base_url?: string | null;
}

export interface TestEndpoint {
  id: string;
  name: string;
  method: string;
  path: string;
  project_id: string;
  folder_id: string | null;
  resource_id: string | null;
}

export interface TestFolder {
  id: string;
  name: string;
  parent_id: string | null;
  project_id: string;
}

export interface TestExample {
  id: string;
  name: string;
  endpoint_id: string;
  request_headers: Record<string, string> | null;
  request_body: unknown;
  response_status_code: number | null;
  order: number;
}

export interface TestEnvironment {
  id: string;
  name: string;
  project_id: string;
}

export interface TestVariable {
  id: string;
  key: string;
  value: string | null;
}

export interface TestResource {
  id: string;
  name: string;
  project_id: string;
}

export interface TestField {
  id: string;
  name: string;
  type: string;
  required: boolean;
  nullable: boolean;
  enum_values: string[];
}

// ── Utilities ─────────────────────────────────────────────────────────────────

/** Unique email per invocation — prevents cross-test pollution. */
export function uniqueEmail(prefix = 'e2e'): string {
  return `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@test.local`;
}

/** Unique display name per invocation. */
export function uniqueName(prefix = 'E2E'): string {
  return `${prefix} ${Date.now().toString(36).toUpperCase()}`;
}

// ── Internal fetch helpers ────────────────────────────────────────────────────

async function req<T>(
  method: string,
  path: string,
  body?: unknown,
  token?: string,
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${method} ${path} → ${res.status}: ${text}`);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ── Auth ──────────────────────────────────────────────────────────────────────

export async function registerUser(
  name?: string,
  email?: string,
  password = 'Password123!',
): Promise<TestUser> {
  const resolvedName = name ?? uniqueName('User');
  const resolvedEmail = email ?? uniqueEmail();
  const data = await req<{ token: string; user: { id: string; name: string; email: string } }>(
    'POST', '/auth/register',
    { name: resolvedName, email: resolvedEmail, password, password_confirmation: password },
  );
  return { id: data.user.id, name: data.user.name, email: resolvedEmail, token: data.token };
}

export async function loginUser(email: string, password = 'Password123!'): Promise<{ token: string }> {
  return req<{ token: string }>('POST', '/auth/login', { email, password, device_name: 'e2e-test' });
}

// ── Projects ──────────────────────────────────────────────────────────────────

export async function createProject(token: string, name?: string): Promise<TestProject> {
  const data = await req<{ data: TestProject }>('POST', '/projects', { name: name ?? uniqueName('Project') }, token);
  return data.data;
}

export async function deleteProject(token: string, id: string): Promise<void> {
  await req<void>('DELETE', `/projects/${id}`, undefined, token);
}

export async function updateProject(
  token: string,
  id: string,
  patch: { base_url?: string | null; name?: string },
): Promise<TestProject> {
  const data = await req<{ data: TestProject }>('PUT', `/projects/${id}`, patch, token);
  return data.data;
}

// ── Endpoints ─────────────────────────────────────────────────────────────────

export async function createEndpoint(
  token: string,
  projectId: string,
  opts: { name?: string; method?: string; path?: string; folderId?: string | null } = {},
): Promise<TestEndpoint> {
  const data = await req<{ data: TestEndpoint }>(
    'POST',
    `/projects/${projectId}/endpoints`,
    {
      name: opts.name ?? uniqueName('Endpoint'),
      method: opts.method ?? 'GET',
      path: opts.path ?? 'https://httpbin.org/get',
      auth_type: 'none',
      auth_required: false,
      folder_id: opts.folderId ?? null,
    },
    token,
  );
  return data.data;
}

export async function updateEndpoint(
  token: string,
  endpointId: string,
  patch: { folder_id?: string | null },
): Promise<TestEndpoint> {
  const data = await req<{ data: TestEndpoint }>('PUT', `/endpoints/${endpointId}`, patch, token);
  return data.data;
}

// ── Folders ───────────────────────────────────────────────────────────────────

export async function createFolder(
  token: string,
  projectId: string,
  opts: { name?: string; parentId?: string | null; order?: number } = {},
): Promise<TestFolder> {
  const data = await req<{ data: TestFolder }>(
    'POST',
    `/projects/${projectId}/folders`,
    { name: opts.name ?? uniqueName('Folder'), parent_id: opts.parentId ?? null, order: opts.order ?? 0 },
    token,
  );
  return data.data;
}

// ── Examples ──────────────────────────────────────────────────────────────────

export async function createExample(
  token: string,
  endpointId: string,
  opts: {
    name?: string;
    requestHeaders?: Record<string, string>;
    requestBody?: unknown;
    responseStatusCode?: number;
    responseBody?: unknown;
    order?: number;
  } = {},
): Promise<TestExample> {
  const data = await req<{ data: TestExample }>(
    'POST',
    `/endpoints/${endpointId}/examples`,
    {
      name: opts.name ?? uniqueName('Example'),
      request_headers: opts.requestHeaders ?? null,
      request_query_params: null,
      request_body: opts.requestBody ?? null,
      response_status_code: opts.responseStatusCode ?? 200,
      response_body: opts.responseBody ?? null,
      order: opts.order ?? 1,
    },
    token,
  );
  return data.data;
}

// ── Environments ──────────────────────────────────────────────────────────────

export async function createEnvironment(
  token: string,
  projectId: string,
  name?: string,
): Promise<TestEnvironment> {
  const data = await req<{ data: TestEnvironment }>(
    'POST', `/projects/${projectId}/environments`, { name: name ?? uniqueName('Env') }, token,
  );
  return data.data;
}

export async function createEnvironmentVariable(
  token: string,
  envId: string,
  key: string,
  value: string,
): Promise<TestVariable> {
  const data = await req<{ data: TestVariable }>(
    'POST', `/environments/${envId}/variables`, { key, value }, token,
  );
  return data.data;
}

// ── Project Variables ─────────────────────────────────────────────────────────

export async function createProjectVariable(
  token: string,
  projectId: string,
  key: string,
  value: string,
): Promise<TestVariable> {
  const data = await req<{ data: TestVariable }>(
    'POST', `/projects/${projectId}/variables`, { key, value }, token,
  );
  return data.data;
}

// ── Resources & Fields (for drift detection setup) ────────────────────────────

export async function createResource(
  token: string,
  projectId: string,
  name?: string,
): Promise<TestResource> {
  const data = await req<{ data: TestResource }>(
    'POST', `/projects/${projectId}/resources`, { name: name ?? uniqueName('Resource') }, token,
  );
  return data.data;
}

export async function createField(
  token: string,
  resourceId: string,
  opts: {
    name: string;
    type?: string;
    required?: boolean;
    nullable?: boolean;
    enumValues?: string[];
  },
): Promise<TestField> {
  const data = await req<{ data: TestField }>(
    'POST',
    `/resources/${resourceId}/fields`,
    {
      name: opts.name,
      type: opts.type ?? 'string',
      required: opts.required ?? true,
      nullable: opts.nullable ?? false,
      enum_values: opts.enumValues ?? [],
    },
    token,
  );
  return data.data;
}

export async function linkResourceToEndpoint(
  token: string,
  endpointId: string,
  resourceId: string,
  opts: { wrapped?: boolean } = {},
): Promise<void> {
  // `wrapped` is the endpoint's response_wrapped (ADR 030): true (the API default) checks the
  // Resource under a top-level `data` key, false checks it against the whole body.
  const body: Record<string, unknown> = { resource_id: resourceId };
  if (opts.wrapped !== undefined) body.response_wrapped = opts.wrapped;
  await req<unknown>('PUT', `/endpoints/${endpointId}`, body, token);
}

// ── Members ───────────────────────────────────────────────────────────────────

export async function addProjectMember(
  token: string,
  projectId: string,
  userId: string,
  role: 'owner' | 'backend' | 'frontend' | 'qa',
): Promise<void> {
  await req<unknown>('POST', `/projects/${projectId}/members`, { user_id: userId, role }, token);
}
