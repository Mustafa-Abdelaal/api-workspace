/** Background colours for a project's letter square. White text on each `-700` passes AA in both themes. */
const PROJECT_LETTER_COLORS = [
  'bg-blue-700',
  'bg-green-700',
  'bg-yellow-700',
  'bg-orange-700',
  'bg-red-700',
  'bg-purple-700',
  'bg-pink-700',
  'bg-cyan-700',
] as const

/** A fixed colour per project, picked by hashing its id, so a rename keeps the colour and two same-named projects differ. */
export function projectLetterColor(projectId: string): string {
  let hash = 0
  for (let i = 0; i < projectId.length; i++) {
    hash = (hash * 31 + projectId.charCodeAt(i)) | 0
  }
  return PROJECT_LETTER_COLORS[Math.abs(hash) % PROJECT_LETTER_COLORS.length]
}

/** The first letter of the project's name, upper-cased; `?` for a blank name. */
export function projectLetter(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?'
}
