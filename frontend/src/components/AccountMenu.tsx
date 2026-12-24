import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { BookOpen, ChevronDown, Keyboard, LogOut, Megaphone, Moon, PanelTop, RefreshCw, Sparkles, Sun, User, Volume2 } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuGroupLabel,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { PostmanWordsDialog } from '@/components/PostmanWordsDialog'
import { WhatsNewDialog } from '@/components/WhatsNewDialog'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { hasUnseenWhatsNew, markWhatsNewSeen } from '@/lib/whatsNew'
import { stopEffects } from '@/lib/sakuga'
import { ACCOUNT_MENU_POPUP, playMenuToggle } from '@/lib/sakuga/playChrome'
import { ANIME_LEVELS, ANIME_LEVEL_LABELS, type AnimeLevel } from '@/lib/sakuga/setting'
import { usePowerUpEffect } from '@/lib/sakuga/usePowerUpEffect'
import { useThemeEffect } from '@/lib/sakuga/useThemeEffect'
import { cn } from '@/lib/utils'

interface AccountMenuProps {
  /** The menu's button; the caller shares it with useGuardedLogout so the sign-out effect bursts from it too. */
  triggerRef: RefObject<HTMLButtonElement | null>
  onOpenShortcuts: () => void
  onLogout: () => void
  isLoggingOut: boolean
}

/** The avatar menu shared by the workspace top bar and the Profile and Admin page headers. */
export function AccountMenu({ triggerRef, onOpenShortcuts, onLogout, isLoggingOut }: AccountMenuProps) {
  const user = useAuthStore((s) => s.user)
  const onProfilePage = useLocation().pathname === '/profile'
  const theme = useUIStore((s) => s.theme)
  const toggleTheme = useUIStore((s) => s.toggleTheme)
  const animeLevel = useUIStore((s) => s.animeLevel)
  const setAnimeLevel = useUIStore((s) => s.setAnimeLevel)
  const animeSound = useUIStore((s) => s.animeSound)
  const setAnimeSound = useUIStore((s) => s.setAnimeSound)
  const previewTabs = useUIStore((s) => s.previewTabs)
  const setPreviewTabs = useUIStore((s) => s.setPreviewTabs)
  const postmanWordsDialogTrigger = useUIStore((s) => s.postmanWordsDialogTrigger)
  const prefersReducedMotion = usePrefersReducedMotion()
  const queryClient = useQueryClient()
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [postmanWordsOpen, setPostmanWordsOpen] = useState(false)
  const [whatsNewOpen, setWhatsNewOpen] = useState(false)
  // Per browser, read once at mount: opening What's new records the newest entry as seen.
  const [unseen, setUnseen] = useState(hasUnseenWhatsNew)
  const unreadId = useId()

  // The theme and power-up effects anchor on the account-menu trigger (the avatar button), which stays on
  // screen after the menu closes; one mount here covers the menu item, the palette and the shortcut.
  useThemeEffect(triggerRef)
  usePowerUpEffect(triggerRef)

  // The word map dialog's open state is local to this menu, so Search everywhere's "Coming from
  // Postman" command opens it through a store trigger. Remember the counter value seen at mount so
  // a route-change remount (which re-runs this effect) does not reopen the dialog for an old bump.
  const seenPostmanWordsTrigger = useRef(postmanWordsDialogTrigger)
  useEffect(() => {
    if (postmanWordsDialogTrigger === seenPostmanWordsTrigger.current) return
    seenPostmanWordsTrigger.current = postmanWordsDialogTrigger
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronizing to an external cross-panel navigation trigger, not a render-driven derivation
    setPostmanWordsOpen(true)
  }, [postmanWordsDialogTrigger])

  // The item's title only reaches mouse users; the same text is repeated in an sr-only span
  // pointed at by the item's aria-describedby so keyboard and screen-reader users get it too.
  const animeEffectsDescription = prefersReducedMotion
    ? 'Unavailable: your device is set to reduce motion.'
    : 'Sakuga-style hit effects on Send, Save and Workflow runs. Off by default.'

  // Re-fetches every currently-mounted query from the backend, for recovery from a
  // partial-failure request leaving the UI on stale local state — otherwise the only
  // way to force a clean re-fetch of everything is to restart the app.
  async function handleRefreshAll() {
    setIsRefreshing(true)
    try {
      await queryClient.invalidateQueries()
      // invalidateQueries resolves even when the re-fetches fail (a backend that is down, an
      // expired session), so look at the queries still on screen before saying it worked.
      const failed = queryClient.getQueryCache().findAll({ type: 'active' }).some((q) => q.state.status === 'error')
      if (failed) toast.error('Some data could not be refreshed — check your connection and try again')
      else toast.success('Workspace data refreshed')
    } catch {
      toast.error('Refresh failed — check your connection and try again')
    } finally {
      setIsRefreshing(false)
    }
  }

  if (!user) return null

  return (
    <>
      <DropdownMenu onOpenChange={(open) => playMenuToggle(triggerRef.current, open, ACCOUNT_MENU_POPUP)}>
        <DropdownMenuTrigger
          ref={triggerRef}
          disabled={isLoggingOut}
          className="relative h-6 px-1 flex items-center gap-0.5 rounded-sm text-muted-foreground hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          aria-label={isLoggingOut ? 'Logging out…' : 'Account menu'}
          aria-describedby={unseen ? unreadId : undefined}
          title={user.email}>
          <span className="flex size-5 items-center justify-center rounded-full bg-primary/15 text-[11px] font-semibold uppercase text-foreground" aria-hidden="true">
            {(user.name || user.email).trim().charAt(0)}
          </span>
          <ChevronDown size={10} />
          {unseen && <span id={unreadId} className="sr-only">unread</span>}
          {unseen && (
            <span data-testid="whats-new-dot" className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-primary" aria-hidden />
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[200px]">
          <div className="px-2 py-1.5 text-xs text-muted-foreground truncate max-w-60">{user.email}</div>
          <DropdownMenuItem render={<Link to="/profile" aria-current={onProfilePage ? 'page' : undefined} />} className="text-xs gap-2">
            <User size={12} className="shrink-0" />
            Profile
          </DropdownMenuItem>
          <DropdownMenuItem
            closeOnClick={false}
            onClick={() => void handleRefreshAll()}
            disabled={isRefreshing}
            className="text-xs gap-2"
            title="Re-fetch all workspace data from the backend">
            <RefreshCw size={12} className={cn('shrink-0', isRefreshing && 'animate-spin')} />
            Refresh all data
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={toggleTheme}
            className="text-xs gap-2"
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
            {theme === 'dark' ? <Sun size={12} className="shrink-0" /> : <Moon size={12} className="shrink-0" />}
            Toggle theme
          </DropdownMenuItem>
          {/* The dropdown sets `pointer-events-none` on a disabled item, so the hover
              text lives on this wrapper: under reduced motion the item can't be hovered
              and the wrapper's title says why; the sr-only span gives it to assistive tech. */}
          <div title={animeEffectsDescription}>
            <span id="anime-effects-description" className="sr-only">{animeEffectsDescription}</span>
            <DropdownMenuGroup>
              <DropdownMenuGroupLabel className="flex items-center gap-1.5">
                <Sparkles size={12} className="shrink-0" />
                Anime effects
                <span className="rounded-sm border border-border px-1 text-[9px] font-medium uppercase leading-3 text-muted-foreground">Beta</span>
              </DropdownMenuGroupLabel>
              <DropdownMenuRadioGroup
                value={animeLevel}
                onValueChange={(next) => {
                  setAnimeLevel(next as AnimeLevel)
                  if (next === 'off') stopEffects()
                }}>
                {ANIME_LEVELS.map((level) => (
                  <DropdownMenuRadioItem
                    key={level}
                    value={level}
                    disabled={prefersReducedMotion}
                    aria-describedby="anime-effects-description">
                    {ANIME_LEVEL_LABELS[level]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </div>
          <span id="anime-sound-description" className="sr-only">
            Soft sounds on the effects. Off by default; plays even when your device is set to reduce motion.
          </span>
          <DropdownMenuCheckboxItem
            checked={animeSound}
            label="Anime sound"
            className="text-xs gap-2"
            title="Soft sounds on the effects. Off by default; plays even when your device is set to reduce motion."
            aria-describedby="anime-sound-description"
            onCheckedChange={setAnimeSound}>
            <Volume2 size={12} className="shrink-0" />
            Anime sound
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={previewTabs}
            label="Preview tabs"
            className="text-xs gap-2"
            title="A single sidebar click opens a preview tab the next click replaces. Off: every click keeps its tab."
            onCheckedChange={(on) => {
              setPreviewTabs(on)
              if (!on) {
                const { openTabs, pinTab } = useUIStore.getState()
                openTabs.filter((t) => t.preview).forEach((t) => pinTab(t.id))
              }
            }}>
            <PanelTop size={12} className="shrink-0" />
            Preview tabs
          </DropdownMenuCheckboxItem>
          <DropdownMenuItem onClick={onOpenShortcuts} className="text-xs gap-2" title="Keyboard shortcuts (?)">
            <Keyboard size={12} className="shrink-0" />
            Keyboard shortcuts
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              markWhatsNewSeen()
              setUnseen(false)
              setWhatsNewOpen(true)
            }}
            className="text-xs gap-2">
            <Megaphone size={12} className="shrink-0" />
            What's new
            {unseen && <span data-testid="whats-new-item-dot" className="ml-auto size-1.5 rounded-full bg-primary" aria-hidden />}
            {unseen && <span className="sr-only">(unread)</span>}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setPostmanWordsOpen(true)} className="text-xs gap-2">
            <BookOpen size={12} className="shrink-0" />
            Coming from Postman
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onLogout} disabled={isLoggingOut} className="text-xs gap-2">
            <LogOut size={12} className="shrink-0" />
            Log out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <PostmanWordsDialog open={postmanWordsOpen} onOpenChange={setPostmanWordsOpen} />
      <WhatsNewDialog open={whatsNewOpen} onOpenChange={setWhatsNewOpen} />
    </>
  )
}
