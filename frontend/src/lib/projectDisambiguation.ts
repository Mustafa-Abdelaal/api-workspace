import type { Project } from '@/types/project'

function truncate(text: string): string {
  return text.length > 24 ? text.slice(0, 24) + '…' : text
}

/**
 * Returns a map of project id → hint for projects whose names collide
 * (case- and whitespace-insensitive). Only colliding projects appear in the map.
 *
 * Hint rule per colliding group:
 * - If every project in the group has a different owner (names compared
 *   case-insensitively), the hint is `by <owner name>` (name cut to 24 chars + "…"),
 *   or `by you` for the project the current user owns.
 * - Otherwise, if every project in the group has a non-empty description and all those
 *   descriptions (trimmed, cut to 24 chars + "…") differ from each other, use
 *   the description as the hint.
 * - Otherwise every project in the group uses its creation date and time,
 *   formatted compactly (`Oct 12, 2:03 PM`, year only when the group spans
 *   different years). If date hints still collide within the group, seconds are
 *   added; if they still collide, a position marker (`#1`, `#2`) is used.
 *   The row tooltip shows the same hint as the row (`<name> — <hint>`).
 */
export function projectHints(projects: Project[]): Map<string, string> {
  const hints = new Map<string, string>()

  // Group projects by normalized name (trim + lowerCase)
  const groups = new Map<string, Project[]>()
  for (const project of projects) {
    const normalized = project.name.trim().toLowerCase()
    const group = groups.get(normalized) ?? []
    group.push(project)
    groups.set(normalized, group)
  }

  // Process each group with 2+ projects
  for (const group of groups.values()) {
    if (group.length < 2) continue

    // Owner names first: they read better than a description or a date
    const owners = group.map((p) => p.owner_name.trim())
    if (owners.every((o) => o !== '') && new Set(owners.map((o) => o.toLowerCase())).size === group.length) {
      for (let i = 0; i < group.length; i++) {
        hints.set(group[i].id, group[i].my_role === 'owner' ? 'by you' : `by ${truncate(owners[i])}`)
      }
      continue
    }

    // Check if all projects have non-empty descriptions
    const allHaveDescription = group.every((p) => p.description !== null && p.description.trim() !== '')
    if (allHaveDescription) {
      // Generate description hints (trimmed, cut to 24 chars + "…")
      const descHints = group.map((p) => truncate(p.description!.trim()))

      // Check if all description hints are distinct
      if (new Set(descHints).size === group.length) {
        // Use descriptions as hints
        for (let i = 0; i < group.length; i++) {
          hints.set(group[i].id, descHints[i])
        }
        continue
      }
    }

    // Fallback: use creation date/time for all projects in this group
    const years = new Set(group.map((p) => new Date(p.created_at).getFullYear()))
    const baseFormat: Intl.DateTimeFormatOptions = {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }
    if (years.size > 1) baseFormat.year = 'numeric'

    let dateHints = group.map((p) => new Date(p.created_at).toLocaleString('en', baseFormat))

    // Break same-minute collisions by adding seconds
    if (new Set(dateHints).size < group.length) {
      dateHints = group.map((p) => new Date(p.created_at).toLocaleString('en', { ...baseFormat, second: '2-digit' }))
    }

    // Last resort: position markers when even seconds can't break the tie
    if (new Set(dateHints).size < group.length) {
      for (let i = 0; i < group.length; i++) {
        hints.set(group[i].id, `#${i + 1}`)
      }
      continue
    }

    for (let i = 0; i < group.length; i++) {
      hints.set(group[i].id, dateHints[i])
    }
  }

  return hints
}