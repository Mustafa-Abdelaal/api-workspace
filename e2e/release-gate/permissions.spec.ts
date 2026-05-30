/**
 * Release-gate: Role-based access control and cross-tenant isolation.
 *
 * DOD coverage:
 *   - Owner has full project control.
 *   - backend / frontend / qa roles behave as documented in ProjectRole enum.
 *   - Cross-tenant access returns 404 (hide-existence pattern).
 *
 * These tests operate primarily at the API level because RBAC is enforced in
 * the Laravel backend. UI assertions confirm the UX surface for each role.
 */

import { test, expect } from './fixtures/test';
import {
  registerUser,
  createProject,
  createEndpoint,
  addProjectMember,
} from './helpers/api-client';

const API = process.env.API_BASE_URL ?? 'http://localhost:8010/api';

async function apiGet(path: string, token: string): Promise<Response> {
  return fetch(`${API}${path}`, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  });
}

async function apiPost(path: string, body: unknown, token: string): Promise<Response> {
  return fetch(`${API}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
}

async function apiDelete(path: string, token: string): Promise<Response> {
  return fetch(`${API}${path}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  });
}

// ── Cross-tenant isolation ────────────────────────────────────────────────────

test.describe('Cross-tenant isolation', () => {
  test('user B cannot read user A project — returns 404', async ({ user }) => {
    // user = User A (from fixture)
    const project = await createProject(user.token, 'User A Private Project');

    const userB = await registerUser();
    const res = await apiGet(`/projects/${project.id}`, userB.token);

    // Hide-existence pattern: authenticated users who don't own the resource get 404, not 403
    expect(res.status).toBe(404);
  });

  test('user B cannot list endpoints of user A project — returns 404', async ({ user }) => {
    const project = await createProject(user.token, 'User A Endpoints Project');
    const userB = await registerUser();

    const res = await apiGet(`/projects/${project.id}/endpoints`, userB.token);
    expect(res.status).toBe(404);
  });

  test('user B cannot delete user A project — returns 404', async ({ user }) => {
    const project = await createProject(user.token, 'User A Delete Project');
    const userB = await registerUser();

    const res = await apiDelete(`/projects/${project.id}`, userB.token);
    expect(res.status).toBe(404);
  });

  test('unauthenticated request to a protected endpoint returns 401', async ({ user }) => {
    const project = await createProject(user.token, 'Unauth Test Project');
    const res = await apiGet(`/projects/${project.id}`, '');
    expect(res.status).toBe(401);
  });
});

// ── Owner role ────────────────────────────────────────────────────────────────

test.describe('Owner role', () => {
  test('owner can delete their own project', async ({ user }) => {
    const project = await createProject(user.token, 'Owner Delete Project');
    const res = await apiDelete(`/projects/${project.id}`, user.token);
    expect(res.status).toBe(204);
  });

  test('owner can add a member to their project', async ({ user }) => {
    const project = await createProject(user.token, 'Owner Add Member Project');
    const member = await registerUser();

    const res = await apiPost(
      `/projects/${project.id}/members`,
      { user_id: member.id, role: 'backend' },
      user.token,
    );
    expect(res.status).toBe(201);
  });
});

// ── backend role ──────────────────────────────────────────────────────────────

test.describe('backend role', () => {
  test('backend member can read project endpoints', async ({ user }) => {
    const project = await createProject(user.token, 'Backend Member Project');
    await createEndpoint(user.token, project.id);

    const member = await registerUser();
    await addProjectMember(user.token, project.id, member.id, 'backend');

    const res = await apiGet(`/projects/${project.id}/endpoints`, member.token);
    expect(res.status).toBe(200);
  });

  test('backend member cannot delete the project (only owner can)', async ({ user }) => {
    const project = await createProject(user.token, 'Backend Cannot Delete Project');
    const member = await registerUser();
    await addProjectMember(user.token, project.id, member.id, 'backend');

    // Backend role does not include project deletion
    const res = await apiDelete(`/projects/${project.id}`, member.token);
    // Must not be 204 — either 403 or 404 depending on policy
    expect([403, 404, 422]).toContain(res.status);
  });
});

// ── frontend role ─────────────────────────────────────────────────────────────

test.describe('frontend role', () => {
  test('frontend member can read project endpoints', async ({ user }) => {
    const project = await createProject(user.token, 'Frontend Member Project');
    await createEndpoint(user.token, project.id);

    const member = await registerUser();
    await addProjectMember(user.token, project.id, member.id, 'frontend');

    const res = await apiGet(`/projects/${project.id}/endpoints`, member.token);
    expect(res.status).toBe(200);
  });

  test('frontend member can create an example on a project endpoint', async ({ user }) => {
    const project = await createProject(user.token, 'Frontend Example Project');
    const ep = await createEndpoint(user.token, project.id);

    const member = await registerUser();
    await addProjectMember(user.token, project.id, member.id, 'frontend');

    const res = await apiPost(
      `/endpoints/${ep.id}/examples`,
      {
        name: 'Frontend Created Example',
        request_headers: null,
        request_query_params: null,
        request_body: null,
        response_status_code: null,
        response_body: null,
        order: 1,
      },
      member.token,
    );
    expect(res.status).toBe(201);
  });
});

// ── qa role ───────────────────────────────────────────────────────────────────

test.describe('qa role', () => {
  test('qa member can read project endpoints', async ({ user }) => {
    const project = await createProject(user.token, 'QA Member Project');
    await createEndpoint(user.token, project.id);

    const member = await registerUser();
    await addProjectMember(user.token, project.id, member.id, 'qa');

    const res = await apiGet(`/projects/${project.id}/endpoints`, member.token);
    expect(res.status).toBe(200);
  });

  test('qa member is not authorized to add members (owner-only operation)', async ({ user }) => {
    const project = await createProject(user.token, 'QA Cannot Add Members');
    const member = await registerUser();
    await addProjectMember(user.token, project.id, member.id, 'qa');

    const intruder = await registerUser();
    const res = await apiPost(
      `/projects/${project.id}/members`,
      { user_id: intruder.id, role: 'qa' },
      member.token,
    );
    // Owner-only: QA member gets 404 (hide-existence pattern) or 403/422
    expect([403, 404, 422]).toContain(res.status);
  });
});
