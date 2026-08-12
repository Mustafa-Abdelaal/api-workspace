import { describe, expect, it } from 'vitest'
import { computeShellCollapse } from './workspaceShellLayout'

const DEFAULT_SIDEBAR = 256
const DEFAULT_VARIABLES = 340

describe('computeShellCollapse', () => {
  it('keeps the sidebar inline at a comfortable desktop width', () => {
    expect(
      computeShellCollapse({
        windowWidth: 1440,
        sidebarWidth: DEFAULT_SIDEBAR,
        variablesPanelWidth: DEFAULT_VARIABLES,
        variablesPanelOpen: true,
      }),
    ).toEqual({ sidebarOverlay: false })
  })

  it('overlays the sidebar at 900px with default panel widths and the Variables panel open (the reported repro)', () => {
    expect(
      computeShellCollapse({
        windowWidth: 900,
        sidebarWidth: DEFAULT_SIDEBAR,
        variablesPanelWidth: DEFAULT_VARIABLES,
        variablesPanelOpen: true,
      }),
    ).toEqual({ sidebarOverlay: true })
  })

  it('keeps the sidebar inline at 1024px with default panel widths — tight but not yet below the floor', () => {
    // 1024 - 256 - 340 = 428, which is >= MIN_CENTER_WIDTH (400)
    expect(
      computeShellCollapse({
        windowWidth: 1024,
        sidebarWidth: DEFAULT_SIDEBAR,
        variablesPanelWidth: DEFAULT_VARIABLES,
        variablesPanelOpen: true,
      }),
    ).toEqual({ sidebarOverlay: false })
  })

  it('overlays the sidebar at 768px with default panel widths and the Variables panel open', () => {
    expect(
      computeShellCollapse({
        windowWidth: 768,
        sidebarWidth: DEFAULT_SIDEBAR,
        variablesPanelWidth: DEFAULT_VARIABLES,
        variablesPanelOpen: true,
      }),
    ).toEqual({ sidebarOverlay: true })
  })

  it('does not need to overlay the sidebar at 768px when the Variables panel is closed', () => {
    // 768 - 256 - 0 = 512, comfortably above the floor
    expect(
      computeShellCollapse({
        windowWidth: 768,
        sidebarWidth: DEFAULT_SIDEBAR,
        variablesPanelWidth: DEFAULT_VARIABLES,
        variablesPanelOpen: false,
      }),
    ).toEqual({ sidebarOverlay: false })
  })

  it('overlays the sidebar when a user-dragged sidebar alone would violate the floor, even with the Variables panel closed', () => {
    expect(
      computeShellCollapse({
        windowWidth: 900,
        sidebarWidth: 550,
        variablesPanelWidth: DEFAULT_VARIABLES,
        variablesPanelOpen: false,
      }),
    ).toEqual({ sidebarOverlay: true })
  })

  it('respects a custom minCenterWidth override', () => {
    expect(
      computeShellCollapse({
        windowWidth: 900,
        sidebarWidth: DEFAULT_SIDEBAR,
        variablesPanelWidth: DEFAULT_VARIABLES,
        variablesPanelOpen: true,
        minCenterWidth: 200,
      }),
    ).toEqual({ sidebarOverlay: false })
  })
})
