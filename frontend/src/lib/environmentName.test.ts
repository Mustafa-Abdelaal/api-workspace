import { describe, expect, it } from 'vitest'
import { isProductionLikeEnvironment } from './environmentName'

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
