// Pure layout math for the workspace shell's responsive collapse (P0-1).
// The sidebar and Variables panel are fixed-px flex siblings of the center
// request-bar column — with no floor, the column shrinks until controls
// (the Send button) render partially or fully outside the visible area.
//
// Only the sidebar is given an overlay/drawer treatment here. The Variables
// panel deliberately is not: while it's open, its width must be reserved
// from the center column *regardless* of whether it's rendered as a flex
// sibling or an absolutely-positioned overlay — making it an overlay buys
// nothing, since the request-bar row still stretches to fill whatever box
// it's given and would render its controls underneath the overlay's own
// footprint. The sidebar is different because its overlay form defaults to
// *closed* (a slim edge tab), which genuinely frees its width with no
// conflict against the simultaneously-open Variables panel.
export const MIN_CENTER_WIDTH = 400

export interface ShellCollapseInput {
  windowWidth: number
  sidebarWidth: number
  variablesPanelWidth: number
  variablesPanelOpen: boolean
  minCenterWidth?: number
}

export interface ShellCollapseResult {
  sidebarOverlay: boolean
}

export function computeShellCollapse({
  windowWidth,
  sidebarWidth,
  variablesPanelWidth,
  variablesPanelOpen,
  minCenterWidth = MIN_CENTER_WIDTH,
}: ShellCollapseInput): ShellCollapseResult {
  const reservedForVariables = variablesPanelOpen ? variablesPanelWidth : 0
  const sidebarOverlay = windowWidth - sidebarWidth - reservedForVariables < minCenterWidth
  return { sidebarOverlay }
}
