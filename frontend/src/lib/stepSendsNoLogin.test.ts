import { describe, expect, it } from 'vitest'
import { stepSendsNoLogin } from './stepSendsNoLogin'
import type { EndpointAuthType } from '@/types/endpoint'

describe('stepSendsNoLogin', () => {
  const noInherited = { authType: 'none' as const, authConfig: null }
  const bearerInherited = {
    authType: 'bearer' as const,
    authConfig: { type: 'bearer' as const, token: '{{token}}' },
  }

  it('returns true for a none step with no headers', () => {
    expect(
      stepSendsNoLogin({ auth_type: 'none', auth_config: null, headers: {} }, noInherited),
    ).toBe(true)
  })

  it('returns true for an inherit step with project default none', () => {
    expect(
      stepSendsNoLogin({ auth_type: 'inherit', auth_config: null, headers: {} }, noInherited),
    ).toBe(true)
  })

  it('returns false for an inherit step with project default bearer', () => {
    expect(
      stepSendsNoLogin({ auth_type: 'inherit', auth_config: null, headers: {} }, bearerInherited),
    ).toBe(false)
  })

  it('returns false for a step with its own bearer auth', () => {
    expect(
      stepSendsNoLogin(
        { auth_type: 'bearer', auth_config: { type: 'bearer', token: 'abc' }, headers: {} },
        noInherited,
      ),
    ).toBe(false)
  })

  it('returns false for a none step with an Authorization header (any casing)', () => {
    expect(
      stepSendsNoLogin(
        { auth_type: 'none', auth_config: null, headers: { Authorization: 'Bearer abc' } },
        noInherited,
      ),
    ).toBe(false)
    expect(
      stepSendsNoLogin(
        { auth_type: 'none', auth_config: null, headers: { authorization: 'Bearer abc' } },
        noInherited,
      ),
    ).toBe(false)
    expect(
      stepSendsNoLogin(
        { auth_type: 'none', auth_config: null, headers: { 'AUTHORIZATION': 'Bearer abc' } },
        noInherited,
      ),
    ).toBe(false)
  })

  it('returns true for an inherit step resolved to a picked login with auth none', () => {
    const noneLoginInherited = {
      authType: 'none' as const,
      authConfig: null,
    }
    expect(
      stepSendsNoLogin({ auth_type: 'inherit', auth_config: null, headers: {} }, noneLoginInherited),
    ).toBe(true)
  })

  it('returns true for a step with no auth_type (legacy)', () => {
    expect(
      stepSendsNoLogin({ auth_type: null as EndpointAuthType | null, auth_config: null, headers: {} }, noInherited),
    ).toBe(true)
  })

  it('returns false when project default headers contain Authorization (any casing)', () => {
    expect(
      stepSendsNoLogin(
        { auth_type: 'none', auth_config: null, headers: {} },
        noInherited,
        [{ key: 'Authorization' }],
      ),
    ).toBe(false)
    expect(
      stepSendsNoLogin(
        { auth_type: 'none', auth_config: null, headers: {} },
        noInherited,
        [{ key: 'authorization' }],
      ),
    ).toBe(false)
    expect(
      stepSendsNoLogin(
        { auth_type: 'none', auth_config: null, headers: {} },
        noInherited,
        [{ key: 'AUTHORIZATION' }],
      ),
    ).toBe(false)
  })
})