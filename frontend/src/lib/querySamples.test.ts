import { describe, expect, it } from 'vitest'
import { fillQuerySamples } from './querySamples'

const samples = new Map([['per_page', '15']])

describe('fillQuerySamples', () => {
  it('sends an empty parameter with its sample', () => {
    expect(fillQuerySamples('/items?per_page=', samples)).toBe('/items?per_page=15')
  })

  it('leaves a filled value as it is', () => {
    expect(fillQuerySamples('/items?per_page=20', samples)).toBe('/items?per_page=20')
  })

  it('leaves a bare key (no "=") as it is', () => {
    expect(fillQuerySamples('/items?per_page', samples)).toBe('/items?per_page')
  })

  it('leaves an empty parameter with no sample empty', () => {
    expect(fillQuerySamples('/items?page=&per_page=', samples)).toBe('/items?page=&per_page=15')
  })

  it('matches whole keys only', () => {
    expect(fillQuerySamples('/items?xper_page=&per_page_x=', samples)).toBe('/items?xper_page=&per_page_x=')
  })

  it('keeps the fragment, order and {{variables}}, and encodes nothing', () => {
    expect(fillQuerySamples('{{base}}/items?q={{term}}&per_page=#per_page=', new Map([['per_page', 'a b']])))
      .toBe('{{base}}/items?q={{term}}&per_page=a b#per_page=')
  })

  it('leaves an address with no query unchanged', () => {
    expect(fillQuerySamples('/items#per_page=', samples)).toBe('/items#per_page=')
  })
})
