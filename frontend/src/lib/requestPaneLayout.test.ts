import { describe, expect, it } from 'vitest'
import { requestPaneLayout } from './requestPaneLayout'

describe('requestPaneLayout', () => {
  it('lets the request pane fill the Run view before the first Send', () => {
    const layout = requestPaneLayout({ split: null, started: false, fullScreen: false })
    expect(layout.collapsed).toBe(true)
    expect(layout.request).toMatchObject({ flex: '1 1 0%', minHeight: 180 })
    expect(layout.response).toEqual({ flexShrink: 0 })
  })

  it('splits the Run view in half once something was sent', () => {
    const layout = requestPaneLayout({ split: null, started: true, fullScreen: false })
    expect(layout.collapsed).toBe(false)
    expect(layout.request).toMatchObject({ flex: '1 1 0%', minHeight: 180 })
    expect(layout.response).toMatchObject({ flex: '1 1 0%', minHeight: 200 })
  })

  it('keeps a dragged split in every case, including before the first Send', () => {
    for (const started of [false, true]) {
      const layout = requestPaneLayout({ split: 520, started, fullScreen: false })
      expect(layout.collapsed).toBe(false)
      expect(layout.request).toMatchObject({ height: 520, minHeight: 100, flexShrink: 0 })
      expect(layout.response).toMatchObject({ flex: '1 1 0%', minHeight: 200 })
    }
  })

  it('leaves the request bar at its natural height in full screen', () => {
    for (const split of [null, 520]) {
      const layout = requestPaneLayout({ split, started: false, fullScreen: true })
      expect(layout.collapsed).toBe(false)
      expect(layout.request).toEqual({})
      expect(layout.response).toMatchObject({ flex: '1 1 0%', minHeight: 200 })
    }
  })
})
