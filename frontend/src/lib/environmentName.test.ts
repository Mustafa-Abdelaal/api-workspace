import { describe, expect, it } from 'vitest'
import type { Environment } from '@/types/variable'
import { firstStartingEnvironment, isProductionLikeEnvironment } from './environmentName'

function env(id: string, name: string, overrides: Partial<Environment> = {}): Environment {
  return { id, project_id: 'proj-1', name, is_active: false, is_local: false, expires_at: null, created_at: '', updated_at: '', ...overrides }
}

describe('firstStartingEnvironment', () => {
  it('returns the first non-production shared environment in list order', () => {
    const envs = [env('env-1', 'Production'), env('env-2', 'Staging'), env('env-3', 'Dev')]
    expect(firstStartingEnvironment(envs)).toEqual(env('env-2', 'Staging'))
  })

  it('skips Production, prod-eu and an is_local row', () => {
    const envs = [
      env('env-1', 'Production'),
      env('env-2', 'prod-eu'),
      { ...env('env-3', 'local'), is_local: true },
      env('env-4', 'Staging'),
    ]
    expect(firstStartingEnvironment(envs)).toEqual(env('env-4', 'Staging'))
  })

  it('returns undefined for an empty list', () => {
    expect(firstStartingEnvironment([])).toBeUndefined()
  })

  it('returns undefined when every environment is production-like', () => {
    expect(firstStartingEnvironment([env('env-1', 'Production'), env('env-2', 'prod-eu')])).toBeUndefined()
  })

  it('returns undefined when the only environment is private local', () => {
    expect(firstStartingEnvironment([{ ...env('env-1', 'local'), is_local: true }])).toBeUndefined()
  })

  it.each(['pre-prod', 'Pre-Production', 'product-catalog'])('does not skip %s', (name) => {
    expect(firstStartingEnvironment([env('env-1', name)])).toEqual(env('env-1', name))
  })
})

describe('isProductionLikeEnvironment', () => {
  it.each(['Production', 'production', 'PROD', 'prod-eu', 'EU Live', 'live', 'api_prod', 'ProdUS', 'Prod (read-only)', 'Prod2', 'prod1', 'live2', 'Prod2-EU', 'EUProd', 'APIProd'])(
    'flags %s',
    (name) => {
      expect(isProductionLikeEnvironment(name)).toBe(true)
    },
  )

  it.each(['Staging', 'Local', 'product-catalog', 'Products', 'liveness', 'preproduction', 'deliver', 'prodigy', 'product2', 'preprod1', 'pre-prod', 'Pre-Production', 'Non Prod', ''])(
    'does not flag %s',
    (name) => {
      expect(isProductionLikeEnvironment(name)).toBe(false)
    },
  )
})
