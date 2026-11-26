import { Star } from 'lucide-react'

export const OFFICIAL_BADGE_TITLE = "Postboy's own API, kept current on each deploy. View-only."

// Marks the Postboy API project (is_official) so it doesn't read as any other project in the list.
// The word "Official" stays visible: colour alone would not tell a member what the badge means.
export function OfficialBadge() {
  return (
    <span
      className="inline-flex h-4 shrink-0 items-center gap-0.5 rounded-sm border border-primary/40 px-1 text-[10px] font-medium leading-none text-primary"
      title={OFFICIAL_BADGE_TITLE}
    >
      <Star size={9} className="shrink-0" aria-hidden />
      Official
      <span className="sr-only">. {OFFICIAL_BADGE_TITLE}</span>
    </span>
  )
}
