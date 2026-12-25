import { create } from 'zustand'
import type { Endpoint, HttpMethod, QueryParamRow, EndpointAuthType } from '@/types/endpoint'
import type { RequestDraft, RequestHeader, FormBodyRow, MultipartRow } from '@/types/request'
import { binaryRowOf, newBinaryRow, parseBinaryBody, parseMultipartRows, replaceMultipartRows, textRowsAsUrlencodedRows } from '@/lib/multipartBody'
import type { Field } from '@/types/field'
import type { ChainRule, ChainRuleScope } from '@/types/chain'
import type { JournalEntry } from '@/types/execution'
import type { FormState, DryRunResult, StepFieldTouched, ScenarioSuiteTemplateKey } from '@/lib/stepDraft'
import { parseFormBody } from '@/lib/parseCurl'
import { BODY_FIRST_METHODS } from '@/lib/constants'
import { defaultBodyMode, formRowText, serializeFormRowsToJson, serializeUrlencodedRowsToBody, parseJsonBodyToFormRows } from '@/lib/serializeBody'
import { useExecutionStore } from '@/stores/executionStore'
import { resetScenarioRunStore } from '@/stores/scenarioRunStore'
import { resetLoginSwitchStore } from '@/stores/loginSwitchStore'
import { AUTH_STORAGE_KEY } from '@/lib/authStore'
import {
  ANIME_EFFECTS_KEY,
  ANIME_SOUND_KEY,
  ANIME_TUNE_KEY,
  ANIME_VOLUME_KEY,
  DEFAULT_ANIME_VOLUME,
  readAnimeLevel,
  readAnimeSound,
  readAnimeTune,
  parseAnimeTune,
  readAnimeVolume,
  writeAnimeLevel,
  writeAnimeSound,
  writeAnimeTune,
  writeAnimeVolume,
  type AnimeLevel,
  type AnimeTune,
} from '@/lib/sakuga/setting'
import { PREVIEW_TABS_KEY, readPreviewTabs, writePreviewTabs } from '@/lib/tabsPreviewSetting'
import { isSavedWorkflowId } from '@/lib/workflowId'
import { authInjectionKeys, migrateAuthConfig, type AuthConfig } from '@/lib/authInjector'
import { dropRedactedQueryParams, normalizeHeaderKey, REDACTED_HEADER_VALUE } from '@/lib/headerDedupe'
import type { DraftFieldChange } from '@/lib/endpointDraftDiff'
import type { HistoryRestore } from '@/lib/historyRestore'
import {
  clampSplitRatio,
  clearPersistedSplit,
  moveTabIntoPane,
  normalizeSplit,
  persistSplit,
  paneOfTab,
  readPersistedSplit,
  splitOffTab,
  fullScreenGroup,
  tabsOfPane,
  type PaneId,
  type SplitDirection,
  type SplitState,
} from '@/lib/splitPanes'
import type { RequestSnapshot } from '@/lib/requestChanges'
import type { HistoryAuthMode, HistorySendMode } from '@/lib/historySettings'
import { clearLastProject, clearPersistedDrafts, countTabsWithTypedSecrets, persistDrafts, persistLastProject, readLastProject, readPersistedDrafts, refillRedacted, type RedactionMarks, type ServerValues } from '@/lib/tabDraftPersistence'
import { persistWorkflowViews, readPersistedWorkflowViews } from '@/lib/workflowViewPersistence'

// ── Draft seeding (shared by initDraft and syncDraftFromServer) ───────────────

export interface DraftSeedDefaults extends Pick<RequestDraft, 'method' | 'url'> {
  headers?: RequestHeader[]
  queryParams?: QueryParamRow[]
  pathParams?: Record<string, string>
  authType?: EndpointAuthType
  authConfig?: AuthConfig | null
  body?: string
  bodyMode?: 'form' | 'raw' | 'urlencoded' | 'multipart' | 'binary'
  /** The endpoint's saved extraction rules (ADR 034), as tab rows. */
  chainRules?: ChainRule[]
  /** The endpoint's `updated_at` at the moment these defaults were read — lets
   *  `syncDraftFromServer` tell a genuine server-side change apart from an
   *  unrelated refetch of the same data. Unused by `initDraft` beyond recording it. */
  updatedAt?: string
}

type DraftSeedState = Pick<
  RequestState,
  'requestDrafts' | 'queryParamDrafts' | 'pathParamDrafts' | 'authDrafts' | 'bodyModes' | 'formRows' | 'urlencodedRows' | 'multipartRows' | 'draftSeedVersion'
> & Pick<ChainRuleState, 'chainRules'>
type DraftSeedPatch = Partial<DraftSeedState>

/**
 * Builds the store patch that seeds (or, with `force: true`, overwrites) one tab's
 * draft from an endpoint's data — every endpoint-owned field a manual Save persists
 * together (method/url/headers/body/queryParams/auth), plus eagerly parsing the
 * persisted body into Form/Urlencoded rows so a Save fired without ever visiting the
 * Body sub-tab still has the right rows to serialize (see `useSaveEndpointDraft`).
 *
 * `force: false` (initDraft) only fills a field that doesn't exist yet for this tab —
 * a returning tab's in-progress edits are left untouched. `force: true`
 * (syncDraftFromServer) unconditionally overwrites every field — callers are
 * responsible for only invoking it when there's nothing local to lose.
 */
function buildDraftSeedPatch(
  tabId: string,
  defaults: DraftSeedDefaults,
  state: DraftSeedState,
  { force }: { force: boolean },
): DraftSeedPatch {
  const { requestDrafts, queryParamDrafts, pathParamDrafts, authDrafts, bodyModes, formRows, urlencodedRows, multipartRows, chainRules } = state
  const patch: DraftSeedPatch = {}

  if (force || !requestDrafts[tabId]) {
    patch.requestDrafts = {
      ...requestDrafts,
      [tabId]: {
        method: defaults.method,
        url: defaults.url,
        headers: defaults.headers ?? [],
        body: defaults.body ?? '',
      },
    }
  }
  if ((force || !queryParamDrafts[tabId]) && defaults.queryParams) {
    patch.queryParamDrafts = { ...queryParamDrafts, [tabId]: defaults.queryParams }
  }
  if ((force || !pathParamDrafts[tabId]) && defaults.pathParams) {
    patch.pathParamDrafts = { ...pathParamDrafts, [tabId]: defaults.pathParams }
  }
  if ((force || !authDrafts[tabId]) && defaults.authType) {
    patch.authDrafts = {
      ...authDrafts,
      [tabId]: {
        authType: defaults.authType,
        config: migrateAuthConfig(defaults.authConfig ?? null, defaults.authType as AuthConfig['type']),
      },
    }
  }
  if ((force || !bodyModes[tabId]) && defaults.bodyMode) {
    patch.bodyModes = { ...bodyModes, [tabId]: defaults.bodyMode }
    if (force || !formRows[tabId]) {
      const rows = defaults.bodyMode === 'form' ? parseJsonBodyToFormRows(defaults.body ?? '') : null
      if (rows) patch.formRows = { ...formRows, [tabId]: rows }
      else if (force) patch.formRows = { ...formRows, [tabId]: [] }
    }
    if ((force || !urlencodedRows[tabId]) && defaults.bodyMode === 'urlencoded' && defaults.body?.trim()) {
      const pairs = parseFormBody(defaults.body).filter((p) => p.key)
      patch.urlencodedRows = {
        ...urlencodedRows,
        [tabId]: pairs.map((p) => ({ id: crypto.randomUUID(), key: p.key, value: p.value, enabled: true })),
      }
    } else if (force && defaults.bodyMode === 'urlencoded') {
      patch.urlencodedRows = { ...urlencodedRows, [tabId]: [] }
    }
    // A saved Form-data body is its rows' JSON, a saved Binary one its file's name; files come back with their name and no file.
    if ((force || !multipartRows[tabId]) && (defaults.bodyMode === 'multipart' || defaults.bodyMode === 'binary')) {
      patch.multipartRows = {
        ...multipartRows,
        [tabId]: defaults.bodyMode === 'binary' ? [parseBinaryBody(defaults.body)] : parseMultipartRows(defaults.body) ?? [],
      }
    }
  }
  if ((force || !chainRules[tabId]) && defaults.chainRules) {
    patch.chainRules = { ...chainRules, [tabId]: defaults.chainRules }
  }
  return patch
}

// ── Theme initialization (runs at module load, before first render) ───────────

const _storedTheme = (localStorage.getItem('theme') as 'dark' | 'light') ?? 'dark'
document.documentElement.classList.toggle('dark', _storedTheme === 'dark')

// ── Panel width initialisation (runs at module load) ──────────────────────────

const _storedVariablesPanelWidth = Number(localStorage.getItem('variablesPanelWidth') || '340')
const _storedSidebarWidth = Number(localStorage.getItem('sidebarWidth') || '256')
/** The full-screen response's request side menu (width in px, drag-resized like the Variables panel). */
export const RESPONSE_SIDE_MENU_DEFAULT_WIDTH = 380
const _storedResponseSideMenuWidth = Number(localStorage.getItem('responseSideMenuWidth') || String(RESPONSE_SIDE_MENU_DEFAULT_WIDTH))
/** The environment each project's request was last also sent to, kept in this browser. */
const COMPARE_ENVIRONMENTS_KEY = 'postboy:compare-environments'
function _readCompareEnvironments(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(COMPARE_ENVIRONMENTS_KEY) ?? '{}') as Record<string, string>
  } catch {
    return {}
  }
}

// No stored height → null: lib/requestPaneLayout.ts sizes the panes (request pane fills the Run view
// until the first Send, then 50/50). A height the user dragged to is stored in px and keeps winning;
// a double-click on the divider clears it again.
const _requestResponseSplitRaw = localStorage.getItem('postboy:request-response-split')
const _storedRequestResponseSplit = _requestResponseSplitRaw !== null && Number.isFinite(Number(_requestResponseSplitRaw)) && Number(_requestResponseSplitRaw) > 0
  ? Number(_requestResponseSplitRaw)
  : null

export type FieldColumnSide = 'request' | 'response'
export type FieldColumn = 'name' | 'type'
export type FieldColumnWidths = Record<FieldColumnSide, Partial<Record<FieldColumn, number>>>

const FIELD_COLUMN_WIDTHS_KEY = 'postboy:field-column-widths'

/** The full-screen flags after a tab leaves full screen; in a split both panes' active tabs leave together. */
function _leaveFullScreen(s: { split: SplitState | null; responseFullScreen: Record<string, boolean> }, tabId: string): Record<string, boolean> {
  return fullScreenGroup(s.split, tabId).reduce((flags, id) => (flags[id] ? _without(flags, id) : flags), s.responseFullScreen)
}

/** The full-screen flags with the active tab's cleared: every way into the Variables panel starts by leaving full screen. */
function _leaveActiveFullScreen(s: { activeTabId: string | null; split: SplitState | null; responseFullScreen: Record<string, boolean> }): Record<string, boolean> {
  return s.activeTabId ? _leaveFullScreen(s, s.activeTabId) : s.responseFullScreen
}

/** A copy of a per-tab record without `key`. */
function _without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record }
  delete next[key]
  return next
}

function _readFieldColumnWidths(): FieldColumnWidths {
  try {
    const parsed = JSON.parse(localStorage.getItem(FIELD_COLUMN_WIDTHS_KEY) ?? '{}') as Partial<FieldColumnWidths>
    return { request: parsed.request ?? {}, response: parsed.response ?? {} }
  } catch {
    return { request: {}, response: {} }
  }
}

// ── Active environment (runs at module load, before first render) ─────────────

const ACTIVE_ENV_KEY = 'postboy:active-environment-id'
const _storedActiveEnvironmentId = localStorage.getItem(ACTIVE_ENV_KEY)

/** Projects where this browser's user explicitly picked "No Environment". Without it, the
 *  top bar would re-adopt this account's server-side selection (ADR 037 §1) right after
 *  that choice. Plain localStorage, not store state: it only guards the adoption effect. */
const NO_ENV_PROJECTS_KEY = 'postboy:no-environment-projects'

function readNoEnvironmentProjects(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(NO_ENV_PROJECTS_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

function writeNoEnvironmentProjects(ids: string[]): void {
  try {
    if (ids.length === 0) localStorage.removeItem(NO_ENV_PROJECTS_KEY)
    else localStorage.setItem(NO_ENV_PROJECTS_KEY, JSON.stringify(ids))
  } catch {
    // Storage blocked: the choice just doesn't outlive this page load.
  }
}

export function hasChosenNoEnvironment(projectId: string): boolean {
  return readNoEnvironmentProjects().includes(projectId)
}

export function setChosenNoEnvironment(projectId: string, chosen: boolean): void {
  const ids = readNoEnvironmentProjects().filter((id) => id !== projectId)
  writeNoEnvironmentProjects(chosen ? [...ids, projectId] : ids)
}

// ── Tab persistence helpers ───────────────────────────────────────────────────
// Keyed per-user (2026-08-20 UX audit P1-1) — a logout used to wipe every open tab
// and the active tab id outright (`resetUIStore()`, below), so a returning user with
// five projects and ten open tabs landed back on a first-run empty state. Namespacing
// by user id means a different account simply finds its own (empty) namespace —
// multi-user hygiene is preserved — while the same user's own tabs survive a
// logout/login cycle on the same machine.

const TABS_KEY = 'postboy:open-tabs'
const ACTIVE_TAB_KEY = 'postboy:active-tab-id'

/** Reads the current user's id synchronously out of `authStore`'s own persisted
 *  localStorage entry — safe to call at module load, before `authStore` itself has
 *  been imported/rendered anywhere, since zustand's `persist` middleware writes
 *  this key synchronously (mirrors the `_storedTheme`-style reads above). */
function _readAuthUserId(): string | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { state?: { user?: { id?: string } } }
    return parsed.state?.user?.id ?? null
  } catch {
    return null
  }
}

let _activeUserId: string | null = _readAuthUserId()

function _tabsStorageKeys(userId: string | null): { tabs: string; activeTab: string } {
  const suffix = userId ?? '__anonymous__'
  return { tabs: `${TABS_KEY}:${suffix}`, activeTab: `${ACTIVE_TAB_KEY}:${suffix}` }
}

function _readPersistedTabs(userId: string | null): { openTabs: WorkspaceTab[]; activeTabId: string | null } {
  try {
    const keys = _tabsStorageKeys(userId)
    const raw = localStorage.getItem(keys.tabs)
    const parsed: WorkspaceTab[] = raw ? (JSON.parse(raw) as WorkspaceTab[]) : []
    // Safety net for odd stored data: a scenario tab with a client-only temp id (never written
    // by _persistTabs) is dropped rather than restored to a blank create form.
    const openTabs = parsed.filter((t) => t.type !== 'scenario' || isSavedWorkflowId(t.id))
    const storedActiveTabId = localStorage.getItem(keys.activeTab) ?? null
    // The active tab may be one that is never persisted (Scratchpad, unsaved Workflow, Example) —
    // fall back to the last restored tab rather than restoring to "no tab selected".
    const activeTabId = openTabs.some((t) => t.id === storedActiveTabId)
      ? storedActiveTabId
      : (openTabs[openTabs.length - 1]?.id ?? null)
    return { openTabs, activeTabId }
  } catch {
    return { openTabs: [], activeTabId: null }
  }
}

function _persistTabs(openTabs: WorkspaceTab[], activeTabId: string | null): void {
  const keys = _tabsStorageKeys(_activeUserId)
  // Saved Workflow tabs persist across a reload, like endpoint tabs — a saved Workflow has a
  // real ULID, so its tab re-seeds its Edit view from the stored suite on load. An unsaved
  // create tab's id is a client-only temp uuid with no backend counterpart (and its draft is
  // in-memory only), so it is dropped rather than restored to a blank form.
  // Example tabs are excluded too: a throwaway request seeded from the example, whose
  // draft is in-memory only — reopening the example re-seeds it fresh.
  // History tabs are also excluded: they are a scratch view of a recorded row, not persisted.
  // So are folder checks: their results are held in memory only.
  localStorage.setItem(keys.tabs, JSON.stringify(openTabs.filter((t) => t.type !== 'scratchpad' && (t.type !== 'scenario' || isSavedWorkflowId(t.id)) && t.type !== 'example' && t.type !== 'history' && t.type !== 'folder-check')))
  if (activeTabId != null) {
    localStorage.setItem(keys.activeTab, activeTabId)
  } else {
    localStorage.removeItem(keys.activeTab)
  }
}

const _restoredTabs = _readPersistedTabs(_activeUserId)
// Unsaved drafts of the restored tabs and the last project (UX-restore-tabs-after-reload).
const _restoredDrafts = readPersistedDrafts(_activeUserId, new Set(_restoredTabs.openTabs.map((t) => t.id)))
/** Restored blanks that held the endpoint's saved value, per tab, until the tab's first seed refills them. */
let _pendingRedactionMarks: Record<string, RedactionMarks> = _restoredDrafts.redactionMarks
/** The endpoint values each tab was last seeded from (memory only): tells a blanked server value from a typed one. */
let _seedServerValues: Record<string, ServerValues> = {}

/** A project selected only because it was remembered (no restored tab chose it). It is checked
 *  once against the person's project list, which drops it if it was deleted meanwhile. */
let _unverifiedLastProjectId: string | null = null

function _restoreSelectedProject(userId: string | null, tabs: WorkspaceTab[], activeTabId: string | null): string | null {
  const fromTab = _projectIdForTab(tabs, activeTabId)
  _unverifiedLastProjectId = fromTab ? null : readLastProject(userId)
  return fromTab ?? _unverifiedLastProjectId
}

// ── Recently opened endpoints ─────────────────────────────────────────────────
// Namespaced by user id, same rationale and pattern as tab persistence above
// (2026-08-20 UX audit §21 "Recents + favourites") — fills the "no project
// selected" empty state for a returning user with somewhere to go, instead of a
// dead first-run hero. Denormalized (name/method/path captured at open time,
// not re-fetched) to avoid a per-recent network lookup across projects; may go
// stale if the endpoint is later renamed, an accepted tradeoff for a
// low-stakes navigation shortcut.

const RECENTS_KEY = 'postboy:recent-endpoints'
const RECENTS_CAP = 8

export interface RecentEndpoint {
  endpointId: string
  projectId: string
  method: HttpMethod
  name: string
  path: string
}

function _recentsStorageKey(userId: string | null): string {
  return `${RECENTS_KEY}:${userId ?? '__anonymous__'}`
}

function _readPersistedRecents(userId: string | null): RecentEndpoint[] {
  try {
    const raw = localStorage.getItem(_recentsStorageKey(userId))
    return raw ? (JSON.parse(raw) as RecentEndpoint[]) : []
  } catch {
    return []
  }
}

function _persistRecents(recents: RecentEndpoint[]): void {
  localStorage.setItem(_recentsStorageKey(_activeUserId), JSON.stringify(recents))
}

const _restoredRecents = _readPersistedRecents(_activeUserId)

// ── My recent sends (UX-postman-history-global, option B) ───────────────────────
// A light, client-side list of the requests this user sent from an endpoint tab, so
// Search everywhere and the sidebar can reload one into Run. Namespaced by user id like
// Recents. Only the redacted shared URL and a few labels are kept here: never headers,
// bodies or credentials (the full request is re-read from the endpoint's own server
// history, which masks secrets, when the user loads it). Server history keeps 50 per
// endpoint, so a send can be gone by the time it is loaded (the load then says so).

const SENDS_KEY = 'postboy:recent-sends'
export const RECENT_SENDS_CAP = 12

export interface RecentSend {
  /** The server history entry's id: what Load into Run matches on. */
  id: string
  endpointId: string
  projectId: string
  method: HttpMethod
  /** Endpoint name at send time (denormalized, like RecentEndpoint). */
  name: string
  /** The redacted (shared) URL. */
  url: string
  status: number
  /** ISO timestamp of the send. */
  sentAt: string
  environmentName: string | null
}

function _sendsStorageKey(userId: string | null): string {
  return `${SENDS_KEY}:${userId ?? '__anonymous__'}`
}

function _readPersistedSends(userId: string | null): RecentSend[] {
  try {
    const raw = localStorage.getItem(_sendsStorageKey(userId))
    return raw ? (JSON.parse(raw) as RecentSend[]) : []
  } catch {
    return []
  }
}

function _persistSends(sends: RecentSend[]): void {
  localStorage.setItem(_sendsStorageKey(_activeUserId), JSON.stringify(sends))
}

const _restoredSends = _readPersistedSends(_activeUserId)

/** A send the user asked to load into Run: consumed by WorkspacePage once the endpoint's tab is active. */
export interface PendingSendLoad {
  entryId: string
  endpointId: string
}

// ── Favorite (pinned) endpoints ────────────────────────────────────────────────
// Namespaced by user id, same rationale and pattern as Recents above (2026-08-20
// UX audit §21 "Recents + favourites") — unlike Recents, never auto-evicted: a
// favorite is an explicit user choice, not a byproduct of navigation, so there's
// no reason to cap or age it out. Same denormalized shape as RecentEndpoint for
// the same reason (cheap display in the empty state without a per-favorite fetch).

const FAVORITES_KEY = 'postboy:favorite-endpoints'

export type FavoriteEndpoint = RecentEndpoint

function _favoritesStorageKey(userId: string | null): string {
  return `${FAVORITES_KEY}:${userId ?? '__anonymous__'}`
}

function _readPersistedFavorites(userId: string | null): FavoriteEndpoint[] {
  try {
    const raw = localStorage.getItem(_favoritesStorageKey(userId))
    return raw ? (JSON.parse(raw) as FavoriteEndpoint[]) : []
  } catch {
    return []
  }
}

function _persistFavorites(favorites: FavoriteEndpoint[]): void {
  localStorage.setItem(_favoritesStorageKey(_activeUserId), JSON.stringify(favorites))
}

const _restoredFavorites = _readPersistedFavorites(_activeUserId)

// ── Recent global search queries ───────────────────────────────────────────────
// Namespaced by user id, same pattern as Recents/Favorites above (2026-08-22 UX
// audit follow-up, command-palette opportunity, scoped) — global search (Ctrl+K)
// always started blank with no memory of what was searched before.

const RECENT_SEARCHES_KEY = 'postboy:recent-search-queries'
const RECENT_SEARCHES_CAP = 8

function _recentSearchesStorageKey(userId: string | null): string {
  return `${RECENT_SEARCHES_KEY}:${userId ?? '__anonymous__'}`
}

function _readPersistedRecentSearches(userId: string | null): string[] {
  try {
    const raw = localStorage.getItem(_recentSearchesStorageKey(userId))
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
}

function _persistRecentSearches(queries: string[]): void {
  localStorage.setItem(_recentSearchesStorageKey(_activeUserId), JSON.stringify(queries))
}

const _restoredRecentSearches = _readPersistedRecentSearches(_activeUserId)

// ── Contract Health "last viewed" per project ─────────────────────────────────
// Namespaced by user id, same pattern as Recents/Favorites/Recent Searches above
// (2026-08-22 UX audit follow-up, "contract change history" opportunity, scoped)
// — lets ContractHealthTab flag rows whose lastModifiedAt is newer than the last
// time this user opened this project's Contract Health tab, with no new backend
// persistence or schema change.

const CONTRACT_HEALTH_LAST_VIEWED_KEY = 'postboy:contract-health-last-viewed'

function _contractHealthLastViewedStorageKey(userId: string | null): string {
  return `${CONTRACT_HEALTH_LAST_VIEWED_KEY}:${userId ?? '__anonymous__'}`
}

function _readPersistedContractHealthLastViewed(userId: string | null): Record<string, string> {
  try {
    const raw = localStorage.getItem(_contractHealthLastViewedStorageKey(userId))
    return raw ? (JSON.parse(raw) as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function _persistContractHealthLastViewed(byProject: Record<string, string>): void {
  localStorage.setItem(_contractHealthLastViewedStorageKey(_activeUserId), JSON.stringify(byProject))
}

const _restoredContractHealthLastViewed = _readPersistedContractHealthLastViewed(_activeUserId)

// ── Legacy global variables ────────────────────────────────────────────────────
// Global variables used to live only in this browser's localStorage (and were wiped
// on logout). They're now stored on the user's account (`/api/global-variables`); this
// key is only read once, to import whatever a browser still holds from before that
// move — see `useImportLegacyGlobalVariables`.

const GLOBAL_VARS_KEY = 'postboy:global-variables'

export function readLegacyGlobalVariables(): Array<{ key: string; value: string }> {
  try {
    const raw = localStorage.getItem(GLOBAL_VARS_KEY)
    const rows = raw ? (JSON.parse(raw) as unknown) : []
    if (!Array.isArray(rows)) return []
    return rows.filter(
      (r): r is { key: string; value: string } =>
        typeof r?.key === 'string' && typeof r?.value === 'string',
    )
  } catch {
    return []
  }
}

export function clearLegacyGlobalVariables(): void {
  localStorage.removeItem(GLOBAL_VARS_KEY)
}

/** projectId of the tab with the given id, or null if not found / tab has no fixed project (e.g. scratchpad). */
function _projectIdForTab(tabs: WorkspaceTab[], id: string | null): string | null {
  if (!id) return null
  return tabs.find((t) => t.id === id)?.projectId || null
}

// ── UI State ──────────────────────────────────────────────────────────────────

/** One readiness count narrowing a project's endpoint tree: the ids the Integrations tab's gap
 *  lists, that count's own label, and whether the server's list cap cut the gap short. */
export interface SidebarReadinessFilter {
  label: string
  ids: string[]
  capped: boolean
}

interface UIState {
  sidebarOpen: boolean
  setSidebarOpen: (open: boolean) => void
  toggleSidebar: () => void

  selectedProjectId: string | null
  setSelectedProject: (id: string | null) => void

  theme: 'dark' | 'light'
  toggleTheme: () => void

  /** Anime effects level, per browser; `off` is the default. */
  animeLevel: AnimeLevel
  setAnimeLevel: (level: AnimeLevel) => void
  animeSound: boolean
  setAnimeSound: (on: boolean) => void
  /** 0–100. */
  animeVolume: number
  setAnimeVolume: (volume: number) => void
  animeTune: AnimeTune
  setAnimeTune: (tune: AnimeTune) => void

  /** Passing runs in a row per Workflow suite id (the anime green streak). Memory only, never
   *  persisted: a reload starts at 0 (docs/plans/SAKUGA-FX-2.md §3.2). */
  greenStreaks: Record<string, number>
  setGreenStreak: (suiteId: string, count: number) => void

  /** A single sidebar click opens a preview tab; off makes every click keep its tab (per browser). */
  previewTabs: boolean
  setPreviewTabs: (on: boolean) => void

  /** Ephemeral variable overrides — highest resolver priority, never persisted. */
  sessionOverrides: Record<string, string>
  setSessionOverride: (key: string, value: string) => void
  clearSessionOverride: (key: string) => void
  clearAllSessionOverrides: () => void

  /** Right-panel width in px, persisted to localStorage key `variablesPanelWidth`. */
  variablesPanelWidth: number
  setVariablesPanelWidth: (width: number) => void

  /** Left sidebar width in px, persisted to localStorage key `sidebarWidth`. */
  sidebarWidth: number
  setSidebarWidth: (width: number) => void

  /** Request/response split height in px, persisted to localStorage key `postboy:request-response-split`;
   *  null until the user drags the divider (or after a double-click on it), meaning the default layout. */
  requestResponseSplit: number | null
  compareEnvironments: Record<string, string>
  setCompareEnvironment: (projectId: string, environmentId: string) => void
  setRequestResponseSplit: (px: number | null) => void

  /** Contract field tables' Field/Type column widths in px, one set per side (request body vs
   *  response) so the response's extra-keys table and Resource tree stay aligned. A missing width is
   *  the grid's default. Persisted to localStorage key `postboy:field-column-widths`. */
  fieldColumnWidths: FieldColumnWidths
  /** `null` resets that column to the grid's default. */
  setFieldColumnWidth: (side: FieldColumnSide, column: FieldColumn, px: number | null) => void

  /** Bumped each time Ctrl+K is pressed — FolderTreePanel watches this to show + focus the search input. */
  sidebarSearchTrigger: number
  triggerSidebarSearch: () => void

  /** The sidebar endpoint filter's text, per project. Owned by that project's `FolderTreePanel`
   *  (cleared when it unmounts) and also read by `ResourcePanel`, so one filter narrows both the
   *  endpoint tree and the Resources list. */
  sidebarFilterQueries: Record<string, string>
  setSidebarFilterQuery: (projectId: string, query: string) => void

  /** The readiness count filtering a project's endpoint tree, per project (SYNC-READINESS-FILTER-TREE):
   *  set by the Integrations tab's count, dropped with that project's `FolderTreePanel` like the typed
   *  filter, and combined with it. Only the endpoint tree reads it — `ResourcePanel` ignores it. */
  sidebarReadinessFilters: Record<string, SidebarReadinessFilter>
  /** `null` drops the project's filter; an unchanged filter returns the state as it was. */
  setSidebarReadinessFilter: (projectId: string, filter: SidebarReadinessFilter | null) => void

  /** Bumped each time Ctrl+Shift+K is pressed — `TopBar` watches this to open the
   *  cross-project/cross-entity Command Palette overlay (`CommandPalette.tsx`). */
  commandPaletteTrigger: number
  triggerCommandPalette: () => void

  /** Bumped by Search everywhere's "Send request" command — the open request tab's panel
   *  (`RequestPanel` or `ScratchpadPanel`) sends through the same production guard as its
   *  Send button and Ctrl/Cmd+Enter. `WorkspacePage` switches an endpoint tab to its Run view
   *  first, so a command picked from Contract/Examples/History is answered once the panel mounts. */
  sendActiveRequestTrigger: number
  /** The tab the latest command is for — only that tab's panel sends it; any other panel that
   *  mounts while it's pending retires it unsent. */
  sendActiveRequestTabId: string | null
  triggerSendActiveRequest: (tabId: string) => void
  /** The last `sendActiveRequestTrigger` value a panel acted on. Kept here, not in a component
   *  ref, so a panel that mounts after the command (the Run view opening) still answers it once. */
  handledSendActiveRequestTrigger: number
  markSendActiveRequestTriggerHandled: (trigger: number) => void

  /** Asks the response panel of `tabId` to open its Validation tab (the drift line in the summary
   *  card is a button for it). `n` makes a repeat request distinguishable from the last one. */
  validationTabRequest: { tabId: string; n: number } | null
  requestValidationTab: (tabId: string) => void
  /** The summary card's "Use this response" asks that tab's Request panel to open its extract dialog (same counter pattern as validationTabRequest). */
  extractRequest: { tabId: string; n: number } | null
  requestExtract: (tabId: string) => void

  /** Bumped each time Ctrl/Cmd+L is pressed — URLBar watches this to focus its input. */
  urlBarFocusTrigger: number
  triggerUrlBarFocus: () => void

  /** One-shot tab id set by Search everywhere when it opens/activates a request tab —
   *  the URLBar whose tabId matches focuses and clears it. Ctrl/Cmd+L still uses
   *  `triggerUrlBarFocus` (which focuses the URLBar that is mounted when the counter
   *  changes; a bar that mounts later ignores the earlier bump). */
  pendingUrlBarFocusTabId: string | null
  setPendingUrlBarFocusTabId: (tabId: string | null) => void

  /** The last scenario suite opened via a row click — mirrors `activeTabId` for endpoints. Scoped to whichever project's ScenarioSuitePanel set it; a stale id from a different project is simply not found there. */
  activeScenarioSuiteId: string | null
  setActiveScenarioSuiteId: (id: string | null) => void

  /** Bumped each time Ctrl/Cmd+Shift+S is pressed — ScenarioSuitePanel watches this to scroll itself into view. */
  scenarioPanelTrigger: number
  triggerScenarioPanel: () => void

  /** Bumped each time Ctrl/Cmd+Shift+R is pressed — ScenarioSuitePanel watches this to open + auto-run `runScenarioSuiteTargetId`'s run dialog. No-op if unset or not found in the current project's suite list. */
  runActiveScenarioSuiteTrigger: number
  triggerRunActiveScenarioSuite: () => void
  /** What the latest press runs (UX-workflow-run-shortcut-target): the active Workflow tab, else
   * `activeScenarioSuiteId`. Its own field so a press never overwrites the last pick — an unsaved
   * Workflow tab's id matches no suite, and the press then runs nothing. */
  runScenarioSuiteTargetId: string | null
  /** The last `runActiveScenarioSuiteTrigger` value a ScenarioRunView acted on (ran, or skipped
   * for a suite with no steps). Kept here, not in a component ref, because the Run view
   * unmounts on every Run/Edit switch and a fresh ref would replay the old trigger as a run. */
  handledRunActiveScenarioSuiteTrigger: number
  markRunActiveScenarioSuiteTriggerHandled: (trigger: number) => void

  /** Bumped when a global search result opens a Workflow from a different sidebar section — ScenarioSuitePanel watches this to open (not auto-run) `activeScenarioSuiteId`'s run/view dialog. No-op if unset or not found in the current project's suite list. */
  openScenarioSuiteTrigger: number
  triggerOpenScenarioSuite: () => void

  /** Controls the cURL Import dialog globally so both TopBar and URLBar can open it. */
  curlImportDialogOpen: boolean
  setCurlImportDialogOpen: (open: boolean) => void

  /** Drives the project-create-inline form. Shared so both the sidebar `+` and the zero-project empty-state CTA trigger the same flow. */
  isCreatingProject: boolean
  setIsCreatingProject: (creating: boolean) => void

  /** Bumped when a global search "Actions" result opens the keyboard-shortcuts reference — TopBar watches this and opens `ShortcutsDialog`, since that dialog's open state is local to TopBar. */
  shortcutsDialogTrigger: number
  triggerShortcutsDialog: () => void

  /** Bumped when a global search "Actions" result opens the Postman word map — AccountMenu watches this and opens `PostmanWordsDialog`, since that dialog's open state is local to AccountMenu. */
  postmanWordsDialogTrigger: number
  triggerPostmanWordsDialog: () => void

  /** Bumped when Search everywhere's "Import Postman / OpenAPI" command runs — TopBar watches this and opens the Import entrypoint dialog, since that dialog's open state is local to TopBar. */
  importEntrypointTrigger: number
  triggerImportEntrypoint: () => void

  /** Bumped by Search everywhere's "New endpoint" command — `WorkspacePage` opens the new-endpoint dialog, since its open state is local there. */
  newEndpointTrigger: number
  triggerNewEndpoint: () => void
  /** Set by Search everywhere's "New folder" command: the project whose sidebar tree should open its inline new-folder row. A request, not a counter, so a tree that mounts afterwards (the project was collapsed) still picks it up; the tree clears it once used. */
  pendingNewFolderProjectId: string | null
  requestNewFolder: (projectId: string) => void
  clearPendingNewFolder: () => void
}

// ── Tab State ─────────────────────────────────────────────────────────────────

/** A project tab's sub-tab (see `ProjectSettingsView.tsx`), lifted into the store so
 *  `WorkspacePage.tsx` can mirror the active one into the URL the same way it already
 *  mirrors endpoint tabs — see `activeProjectSettingsSubTab` below. */
export type ProjectSettingsSubTab = 'overview' | 'auth' | 'headers' | 'members' | 'integrations' | 'contract-health'

/** The four views of an endpoint tab (the row under the tab strip). */
export type TabViewMode = 'run' | 'contract' | 'examples' | 'history'

export interface WorkspaceTab {
  /** Discriminates endpoint tabs from project-settings/scratchpad/scenario (Workflow) tabs,
   *  and from an Example's own tab (`example`) — a request tab against its endpoint, seeded
   *  from the example, whose edits are never saved back to the endpoint.
   *  A History tab (`history`) shows a recorded request/response in its own tab, editable
   *  but never saved; its id is `historyTabId(entryId)` (`lib/historyTab.ts`).
   *  A folder check (`folder-check`) lists the results of Check folder or Check project; its id
   *  is `folderCheckTabId(folderId)`, or `projectCheckTabId(projectId)` with no `folderId`
   *  (`lib/folderCheck.ts`). */
  type: 'endpoint' | 'project' | 'scratchpad' | 'scenario' | 'example' | 'history' | 'folder-check'
  /** For endpoint tabs: endpointId. For project tabs: projectId. For example tabs:
   *  `exampleTabId(exampleId)` (`lib/exampleDraftSeed.ts`). For history tabs:
   *  `historyTabId(entryId)` (`lib/historyTab.ts`). */
  id: string
  /** For endpoint, example and history tabs: the endpoint's id. Empty string for project tabs. */
  endpointId: string
  /** Example tabs only: the example this tab was opened from. */
  exampleId?: string
  /** History tabs only: the journal entry this tab was opened from. */
  historyEntryId?: string
  /** Folder check tabs only: the folder it checks; unset for a project check. */
  folderId?: string
  /** Needed to invalidate / resolve the correct endpoint list query. */
  projectId: string
  /** Display label for project tabs (project name). */
  label?: string
  /** Endpoint tabs opened by a single sidebar click: shown in italics and replaced by the
   *  next preview open until the user pins it (double-click, an edit, a Send or a drag). */
  preview?: boolean
}

/** A closed tab and the strip position it had, for "Reopen closed tab". */
export interface ClosedTab {
  tab: WorkspaceTab
  index: number
}

/** How many closed tabs "Reopen closed tab" remembers. */
export const RECENTLY_CLOSED_CAP = 10

interface TabState {
  openTabs: WorkspaceTab[]
  /** The focused pane's active tab (the only one when the workspace is not split). */
  activeTabId: string | null
  /** The two-pane split (UX-split-view); null while the workspace shows one pane. Remembered per browser like `openTabs`. */
  split: SplitState | null
  /** "Split right" / "Split down" on a tab: it opens (or, with a split already, moves to) the other pane. Needs two open tabs. */
  splitTab: (tabId: string, direction: SplitDirection) => void
  /** Moves a tab into a pane of the split and focuses it; a pane left with no tab removes the split. */
  moveTabToPane: (tabId: string, pane: PaneId) => void
  setSplitRatio: (ratio: number) => void
  /** Which view (Run, Contract, Examples, History) each endpoint tab shows. Ephemeral; a tab with no entry shows Run. */
  tabViewModes: Record<string, TabViewMode>
  setTabViewMode: (tabId: string, mode: TabViewMode) => void

  /**
   * Open a tab for the given endpoint.
   * If a tab for this endpoint is already open, it is simply activated (no duplicate).
   */
  openTab: (tab: WorkspaceTab) => void

  /**
   * Open an endpoint tab as a preview (a single sidebar click): with Preview tabs on it
   * replaces the strip's existing preview tab in place, and opening an endpoint that
   * already has a tab just focuses it; with the account-menu Preview tabs setting off
   * it opens a normal tab (`openTab`).
   */
  openPreviewTab: (tab: WorkspaceTab) => void

  /** Turn a preview tab into a permanent one. No-op for any other tab. */
  pinTab: (id: string) => void

  /** Move the tab `fromId` to the position of the tab `toId` (drag to reorder). */
  reorderTabs: (fromId: string, toId: string) => void

  /** Tabs closed by the user, newest last, capped at `RECENTLY_CLOSED_CAP`. */
  recentlyClosed: ClosedTab[]

  /** Reopen the most recently closed tab at its old index (or the end) and activate it. */
  reopenClosedTab: () => void

  /**
   * Close a tab by its id.
   * When closing the active tab, the adjacent tab (right if available, else left) is activated.
   * When no tabs remain, activeTabId is set to null.
   * Also removes the tab's request draft and response result from the store.
   */
  /** `remember: false` is for closes the app makes itself (a deleted example, a pruned or swapped tab): they never feed "Reopen closed tab". */
  closeTab: (id: string, opts?: { remember?: boolean }) => void

  setActiveTab: (id: string) => void

  /** Remove all tabs belonging to the given project. Called on project delete. */
  clearProjectTabs: (projectId: string) => void

  /** Close a deleted endpoint's own tab and every Example tab opened from it. */
  closeEndpointTabs: (endpointId: string) => void

  /**
   * Drop any persisted tab whose projectId isn't in the given list of the
   * current user's real projects (e.g. a stale tab restored from
   * localStorage after switching accounts in the same browser). No-ops if
   * every open tab already resolves.
   */
  reconcileTabsWithProjects: (validProjectIds: string[]) => void

  /** Opens another quick-request tab and returns its id. */
  openScratchpad: () => string

  /** Most-recently-opened endpoints, newest first, capped at `RECENTS_CAP`. */
  recentEndpoints: RecentEndpoint[]

  /** Records (or moves-to-front) an endpoint in the recents list. Call alongside
   *  `openTab` wherever an endpoint is opened by the user's own action. */
  recordRecentEndpoint: (entry: RecentEndpoint) => void

  /** The user's own latest sends, newest first, capped at `RECENT_SENDS_CAP` (client-side only). */
  recentSends: RecentSend[]

  /** Records a send; an entry with the same id replaces the older one. */
  recordRecentSend: (send: RecentSend) => void

  /** A recent send waiting to be loaded into its endpoint's Run view (set when its tab is opened). */
  pendingSendLoad: PendingSendLoad | null
  setPendingSendLoad: (load: PendingSendLoad | null) => void

  /** Endpoints the user has explicitly starred, in pin order. Unlike `recentEndpoints`,
   *  never auto-evicted — there's no cap on how many an endpoint a user can pin. */
  favoriteEndpoints: FavoriteEndpoint[]

  /** Toggles an endpoint's favorite state — adds it if absent, removes it if present. */
  toggleFavoriteEndpoint: (entry: FavoriteEndpoint) => void

  /** Most-recently-used global search queries, newest first, capped at `RECENT_SEARCHES_CAP`. */
  recentSearchQueries: string[]

  /** Records (or moves-to-front) a query in the recent searches list. Call when a global
   *  search result is actually selected — not on every keystroke or an aborted/closed search. */
  recordRecentSearchQuery: (query: string) => void

  /** ISO timestamp of the last time this user opened each project's Contract Health tab, keyed by projectId. */
  contractHealthLastViewedAt: Record<string, string>

  /** Marks a project's Contract Health tab as viewed right now. Call once per mount of `ContractHealthTab`,
   *  after capturing the prior value for that project (used to flag rows changed since then). */
  markContractHealthViewed: (projectId: string) => void

  /** Per-tab active sub-tab for project tabs, keyed by tabId (the project's id). Defaults
   *  to 'overview'. Lifted out of `ProjectSettingsView`'s local `useState` so the URL mirror
   *  in `WorkspacePage.tsx` can read it (2026-08-22 UX audit follow-up — project tabs
   *  previously collapsed the URL to bare `/workspace`, unlike endpoint tabs). */
  activeProjectSettingsSubTab: Record<string, ProjectSettingsSubTab>
  setProjectSettingsSubTab: (tabId: string, subTab: ProjectSettingsSubTab) => void

  /** One-shot: the project whose Overview should focus its Base URL field on its next
   *  render — set by the Base URL chip's "Set/Edit in Project Settings" link, cleared by
   *  `OverviewTab` once acted on (2026-10-11 UX audit: the link used to land on Overview
   *  with focus on the page body). */
  pendingBaseUrlFocusProjectId: string | null
  /** Switches the project's settings tab to Overview and asks it to focus Base URL. The
   *  caller still opens the project tab itself. */
  requestBaseUrlFocus: (projectId: string) => void
  clearPendingBaseUrlFocus: () => void
}

// ── Request State ─────────────────────────────────────────────────────────────

interface RequestState {
  /** Per-tab request drafts, keyed by tabId. */
  requestDrafts: Record<string, RequestDraft>

  /**
   * Per-tab set of project default header IDs the user has disabled.
   * Stored as string arrays for Zustand serialization compatibility.
   */
  disabledProjectHeaders: Record<string, string[]>

  /** Toggle a project default header's enabled state for a specific tab. */
  toggleDisabledProjectHeader: (tabId: string, headerId: string) => void

  /**
   * Per-tab Base URL override, keyed by tabId. `true` means this tab's Base URL chip
   * has been switched off — the request is sent with the URL exactly as typed (no
   * project/environment Base URL prefixed) and with no auth injected (endpoint auth and
   * project-default auth both suppressed, since a different host makes this project's
   * auth helper meaningless). Absent/`false` is the default, unchanged behavior.
   * Ephemeral like `disabledProjectHeaders` — not persisted to the endpoint.
   */
  baseUrlDisabled: Record<string, boolean>

  /** Toggle whether `tabId`'s Base URL (and project auth) applies to this request. */
  toggleBaseUrlDisabled: (tabId: string) => void

  /**
   * A History tab's send choice, keyed by tabId: `recorded` (absent, the default) or `current`, which swaps in
   * the selected environment's address, the active login's auth and the project's default headers.
   * Ephemeral UI state: dropped when the tab closes, so a reopened tab starts as recorded, and never
   * saved to the endpoint.
   */
  historySendModes: Record<string, HistorySendMode>
  setHistorySendMode: (tabId: string, mode: HistorySendMode) => void
  /**
   * What credential a History tab's Send carries, keyed by tabId. Absent means the default, which the tab works
   * out from its recording (`defaultHistoryAuthMode`); an entry is the user's own choice and is never overridden.
   * Ephemeral, like `historySendModes`.
   */
  historyAuthModes: Record<string, HistoryAuthMode>
  setHistoryAuthMode: (tabId: string, mode: HistoryAuthMode) => void

  /**
   * Tabs whose response is shown full screen (the workspace chrome out of the way, the request editors in a side
   * menu), keyed by tabId. Ephemeral UI state: dropped when the tab closes and on logout, never persisted.
   */
  responseFullScreen: Record<string, boolean>
  setResponseFullScreen: (tabId: string, on: boolean) => void
  /** Whether the full-screen response's request side menu is open: one choice for the session, shared by every tab. */
  responseSideMenuOpen: boolean
  setResponseSideMenuOpen: (open: boolean) => void
  /** The side menu's width in px, persisted to localStorage key `responseSideMenuWidth`. */
  responseSideMenuWidth: number
  setResponseSideMenuWidth: (width: number) => void

  /**
   * Initialise a draft for `tabId` using the endpoint's defaults. Also seeds
   * `queryParamDrafts`/`authDrafts` (below) when provided, so every endpoint-owned
   * field a manual Save persists together lives in the store from tab-open,
   * independent of which sub-tab the user has actually visited.
   * Idempotent per field: an existing value for `tabId` is left untouched,
   * so switching back to an existing tab never resets in-progress edits.
   */
  initDraft: (tabId: string, defaults: DraftSeedDefaults) => void

  /** Tracks the endpoint `updated_at` each open tab's draft was last seeded from —
   *  lets `syncDraftFromServer` tell "this endpoint changed on the server since we
   *  last looked" apart from "the endpoint list just refetched with the same data". */
  draftSeedVersion: Record<string, string>

  /**
   * Reconciles an open tab's draft with the endpoint's current server state — used
   * when something other than this tab's own Save changed the endpoint (e.g. Project
   * Settings' "remove string from all endpoints" bulk action), which previously left
   * every already-open tab silently showing stale data until manually reopened.
   * No-ops when the tab has unsaved local edits (never clobbers in-progress work) or
   * when `defaults.updatedAt` already matches what the draft was last seeded from.
   */
  syncDraftFromServer: (tabId: string, defaults: DraftSeedDefaults & { updatedAt: string }) => void

  /** Records `tabId`'s draft as already matching the endpoint's `updatedAt` without
   *  touching any draft field — called after a successful manual Save, whose own
   *  response already IS what the draft was just built from, so re-running
   *  `syncDraftFromServer`'s full reseed (new row ids, possible focus loss) would be
   *  pure churn. Without this, the next endpoint-list refetch after a save would
   *  otherwise see a version mismatch and force that unnecessary reseed anyway. */
  markDraftSeeded: (tabId: string, updatedAt: string) => void

  setDraftMethod: (tabId: string, method: HttpMethod) => void
  setDraftUrl: (tabId: string, url: string) => void
  setDraftWaitSeconds: (tabId: string, waitSeconds: number | null) => void

  /**
   * Full-fidelity shadow copy of ParamsEditor's rows (including disabled ones,
   * which never appear in the URL querystring), keyed by tabId. ParamsEditor keeps
   * its own local `rows` state as the render source of truth (preserving its existing
   * URL-bar <-> rows sync behavior) and mirrors every edit here — this is what a manual
   * Save reads, so query param edits survive switching away from the Params sub-tab
   * (which unmounts ParamsEditor) before saving (2026-08-30 auto-save removal).
   */
  queryParamDrafts: Record<string, QueryParamRow[]>
  setQueryParamDraft: (tabId: string, rows: QueryParamRow[]) => void

  /** Per-tab values for the URL's `:name` path params, keyed by name. Read by Send
   *  (`useExecuteRequest`) and a manual Save regardless of which sub-tab is mounted. */
  pathParamDrafts: Record<string, Record<string, string>>
  setPathParamDraft: (tabId: string, values: Record<string, string>) => void

  /** Per-tab draft auth type/config, keyed by tabId — AuthPanel's full state, lifted
   *  here (unlike ParamsEditor) since it has no URL-bar duality to preserve. Marks
   *  the tab unsaved on every write; a manual Save reads this instead of AuthPanel's
   *  props, so edits survive switching away from the Auth sub-tab before saving. */
  authDrafts: Record<string, { authType: EndpointAuthType; config: AuthConfig }>
  setAuthDraft: (tabId: string, authType: EndpointAuthType, config: AuthConfig) => void

  /** Append a new blank, enabled header row to the tab's draft. */
  addHeader: (tabId: string) => void

  /** Remove a header row by its stable id. */
  removeHeader: (tabId: string, headerId: string) => void

  /** Patch any subset of a header row's fields (key, value, enabled). */
  updateHeader: (
    tabId: string,
    headerId: string,
    patch: Partial<Omit<RequestHeader, 'id'>>,
  ) => void

  /** Replace the entire header row list wholesale — the Bulk Edit textarea's commit point. */
  setHeadersBulk: (tabId: string, headers: RequestHeader[]) => void

  setDraftBody: (tabId: string, body: string) => void

  /** Pretty-prints the draft body as JSON (2-space indent). No-op if the body is empty or invalid JSON. */
  formatDraftBody: (tabId: string) => void

  /**
   * Replace the tab's headers and body from a saved example snapshot.
   * No-ops if the draft for tabId does not exist yet.
   */
  loadExampleIntoDraft: (tabId: string, headers: RequestHeader[], body: string) => void

  /**
   * Restore request state from a journal entry into the tab's draft.
   * Forces body mode to 'raw'. Excludes keys listed in projectHeaderKeys
   * to avoid duplicating inherited project-level headers.
   * No-ops if the draft for tabId does not exist yet.
   */
  loadFromHistory: (tabId: string, entry: JournalEntry, projectHeaderKeys?: string[]) => void

  /**
   * Apply a History entry rebased onto an endpoint tab (`buildHistoryRestore`) — the
   * endpoint-tab counterpart to `loadFromHistory`, which the Scratchpad keeps using since
   * its local journal holds real, absolute URLs with no endpoint to rebase onto.
   * No-ops if the draft for tabId does not exist yet.
   */
  restoreDraftFromHistory: (tabId: string, restore: HistoryRestore) => void

  /** Remove all request/response state for this tab. Called by closeTab. */
  clearDraft: (tabId: string) => void

  /** Writes back the request parts of one History-tab Undo (`undoRequestChange`): only the parts
   *  given change, and a missing draft is left alone. */
  applyRequestPatch: (tabId: string, patch: Partial<Pick<RequestSnapshot, 'method' | 'url' | 'pathParams' | 'headers' | 'body' | 'bodyMode' | 'formRows' | 'urlencodedRows' | 'multipartRows'>>) => void

  /** Unconditionally replace (or create) the draft for `tabId`. Used by CurlEditMode and Run Only. */
  replaceDraft: (tabId: string, draft: RequestDraft) => void

  // ── Body form mode ─────────────────────────────────────────────────────────

  /** Per-tab body editor mode, keyed by tabId. Defaults to 'form'. */
  bodyModes: Record<string, 'form' | 'raw' | 'urlencoded' | 'multipart' | 'binary'>

  /** Per-tab key-value rows for the form body editor, keyed by tabId. */
  formRows: Record<string, FormBodyRow[]>

  /** Per-tab key-value rows for the x-www-form-urlencoded body editor, keyed by tabId. */
  urlencodedRows: Record<string, FormBodyRow[]>

  /** Per-tab Text and File rows for the Form-data body editor, keyed by tabId. The files themselves are
   *  not here: they are picked per send and held in `lib/multipartFiles.ts`. */
  multipartRows: Record<string, MultipartRow[]>

  /**
   * Switch the body editor mode for a tab.
   * form       → serializes existing raw body JSON (or seeds from dtoFields) to rows.
   * urlencoded → parses an existing raw urlencoded body, else copies the Form tab's rows
   *              (else seeds from dtoFields), and corrects any explicit Content-Type
   *              header still stuck on application/json.
   * raw        → serializes the rows of whichever mode was active into the draft body
   *              (JSON for Form, `key=value&...` for Urlencoded).
   * multipart  → the Form-data rows: the ones the tab already has, else a Text row for each Form
   *              field (a Postman user finds the same fields there).
   */
  setBodyMode: (tabId: string, mode: 'form' | 'raw' | 'urlencoded' | 'multipart' | 'binary', dtoFields?: Field[]) => void

  addFormRow: (tabId: string) => void
  /** Appends a source-managed endpoint's contract samples (ADR 038 §4) to a tab's Form rows. */
  addSampleFormRows: (tabId: string, rows: FormBodyRow[]) => void
  /** Any edit, switching it on or off included, makes a sample row the team's own value. */
  updateFormRow: (tabId: string, rowId: string, patch: Partial<Omit<FormBodyRow, 'id'>>) => void
  removeFormRow: (tabId: string, rowId: string) => void

  addUrlencodedRow: (tabId: string) => void
  updateUrlencodedRow: (tabId: string, rowId: string, patch: Partial<Omit<FormBodyRow, 'id'>>) => void
  removeUrlencodedRow: (tabId: string, rowId: string) => void
  /** Quick-load: replaces this tab's urlencoded rows with a copy of its Form rows. */
  loadUrlencodedRowsFromForm: (tabId: string) => void

  addMultipartRow: (tabId: string, kind: 'text' | 'file') => void
  updateMultipartRow: (tabId: string, rowId: string, patch: Partial<Omit<MultipartRow, 'id'>>) => void
  removeMultipartRow: (tabId: string, rowId: string) => void

  // ── Contract onboarding nudge ───────────────────────────────────────────────

  /** Per-tab dismissal of the post-response "save as contract" nudge. */
  dismissedContractNudges: Record<string, boolean>
  dismissContractNudge: (tabId: string) => void

  // ── Request panel sub-tab (Params/Headers/Body/Auth/Extractions) ───────────

  /** Per-tab active RequestPanel sub-tab. Lets the metadata strip's Auth chip jump straight to the Auth tab.
   *  `initDraft` fills it on a tab's first open from `defaultRequestSubTab`. */
  activeSubTab: Record<string, RequestSubTab>
  setActiveSubTab: (tabId: string, subTab: RequestSubTab) => void

  // ── Unified save status (Params/Headers/Auth/Method+Path all report here) ──

  /** Per-tab autosave status, reported by every endpoint-persisting editor
   *  (ParamsEditor, HeadersEditor, AuthPanel, RequestPanel's method/path save)
   *  so the tab shows one saved/saving/unsaved signal instead of separate
   *  per-editor indicators (2026-08-20 UX audit P2-2). */
  saveStatus: Record<string, SaveStatus>
  setSaveStatus: (tabId: string, status: SaveStatus) => void

  /** The last-computed draft-vs-saved diff for each endpoint tab (see
   *  `lib/endpointDraftDiff.ts`) — mirrors `saveStatus` in being written only while
   *  that tab's RequestPanel is mounted, so TabBar's unsaved-dot hover tooltip can
   *  read it for any tab without RequestPanel needing to be currently rendered. */
  draftChanges: Record<string, DraftFieldChange[]>
  setDraftChanges: (tabId: string, changes: DraftFieldChange[]) => void

  // ── Resource field manager (cross-component "open resource X for editing") ──

  /** Resource id currently open in ResourceFieldManager, or null when closed.
   *  Lifted out of ResourcePanel's local state so EndpointSummaryCard's
   *  ResourceSummary can open the same dialog instance from the Run/Contract view. */
  fieldManagerResourceId: string | null
  /** Field name to scroll to and highlight once the manager opens — set when navigating
   *  in from a specific response field (JsonTreeNode's "View in contract" action) rather
   *  than from the Resources sidebar list. Null when no specific field was targeted. */
  fieldManagerHighlightFieldName: string | null
  openResourceFieldManager: (resourceId: string, highlightFieldName?: string) => void
  closeResourceFieldManager: () => void
}

export type RequestSubTab = 'params' | 'headers' | 'body' | 'auth' | 'scripts' | 'settings'

/** The sub-tab a request tab opens on (2026-10-05 UX audit UX-request-default-subtab):
 *  Body for a method that carries one, Params otherwise — as Postman and Insomnia do. */
export function defaultRequestSubTab(method: HttpMethod): RequestSubTab {
  return BODY_FIRST_METHODS.has(method) ? 'body' : 'params'
}

export type SaveStatus = 'saved' | 'saving' | 'unsaved'

// ── Scenario (Workflow) tab drafts ─────────────────────────────────────────────
// Workflow-as-a-Tab (P2-7, 2026-08-20 UX audit §21) — a Workflow's authoring form used to
// live entirely in `ScenarioSuiteFormModal`'s local `useState`, discarded the instant the
// dialog closed. Moving it here mirrors `requestDrafts`'s tab-keyed persistence exactly, so
// an in-progress edit survives switching away to another tab and back.

export interface ScenarioSuiteDraft {
  form: FormState
  dryRunResults: Record<string, DryRunResult>
  fieldTouched: Record<string, StepFieldTouched>
  collapsedKeys: string[]
  noExampleHint: Record<string, boolean>
  /** The starter template a new workflow was seeded from. Outlives the one-shot seed so a remount still
   *  knows an untouched template tab is not an unsaved edit. */
  template?: ScenarioSuiteTemplateKey
}

export type ScenarioTabViewMode = 'edit' | 'run'

/** What a Workflow tab applies once on first mount. `initialEndpoints` (with an optional
 *  `initialName`) seeds a new Workflow, one step per endpoint; `appendEndpoints` adds one open step
 *  per endpoint to an existing Workflow's draft, whether or not its tab was already open. */
export interface PendingScenarioSeed {
  initialEndpoints?: Endpoint[]
  appendEndpoints?: Endpoint[]
  initialName?: string
  initialTemplate?: ScenarioSuiteTemplateKey
}

interface ScenarioDraftState {
  /** Per-tab Workflow authoring draft, keyed by tabId (a real suite id in edit mode, or a
   *  client-only temp uuid for an unsaved new Workflow). */
  scenarioDrafts: Record<string, ScenarioSuiteDraft>

  /**
   * Seed a tab's draft from `initialForm`. Idempotent — a tab already holding a draft is
   * left untouched, so switching back to an in-progress edit never resets it. Mirrors
   * `initDraft`'s idempotent-seed pattern for endpoint tabs.
   */
  seedScenarioDraft: (tabId: string, initialForm: FormState, template?: ScenarioSuiteTemplateKey) => void

  /** Patch a tab's draft via an updater function. No-ops if the tab has no draft yet. */
  updateScenarioDraft: (tabId: string, updater: (draft: ScenarioSuiteDraft) => ScenarioSuiteDraft) => void

  /** Drop a tab's draft entirely — used when a just-created Workflow's temp tab id is
   *  swapped for its real, persisted suite id (the new tab re-seeds fresh from the
   *  server response instead of carrying over the temp draft object). */
  discardScenarioDraft: (tabId: string) => void

  /** Per-tab Edit/Run view mode for Workflow tabs, keyed by tabId. Defaults to 'edit'. */
  activeScenarioTabViewMode: Record<string, ScenarioTabViewMode>
  setScenarioTabViewMode: (tabId: string, mode: ScenarioTabViewMode) => void

  /**
   * The run a linked Workflow tab's History row started expanded as, keyed by suite id.
   * UI state only (in-memory, never persisted) — the single source shared by the row's
   * initial expanded state and the `&run=` in the address bar.
   */
  scenarioLinkedRunId: Record<string, string>
  /** Sets the linked run for a suite, or deletes the key when `runId` is null (collapsing the linked row). */
  setScenarioLinkedRun: (suiteId: string, runId: string | null) => void

  /**
   * One-shot create-mode seed for a brand-new Workflow tab (`tabId` is the temp uuid the
   * opener generated) — carries whatever `ScenarioSuiteEditView` needs to apply on its first
   * mount ("Add to Workflow" from an Endpoint's Contract tab, or a starter template picked
   * from the sidebar's New Workflow menu). Consumed and cleared by `ScenarioSuiteEditView`
   * once applied; a tab with no entry here just seeds a blank Workflow.
   */
  pendingScenarioSeed: Record<string, PendingScenarioSeed>
  setPendingScenarioSeed: (tabId: string, seed: PendingScenarioSeed) => void
  clearPendingScenarioSeed: (tabId: string) => void
}

// ── Variable State ────────────────────────────────────────────────────────────

type PanelTab = 'global' | 'project'

interface VariableState {
  globalVariablesPanelOpen: boolean
  /** Toggles the panel; in a full-screen response (where the panel is hidden) it leaves full screen and shows the panel instead. */
  toggleGlobalVariablesPanel: () => void
  /** Opens the panel and leaves the active tab's full-screen response, so the request is always visible. */
  showGlobalVariablesPanel: () => void
  globalVariablesPanelTab: PanelTab
  setGlobalVariablesPanelTab: (tab: PanelTab) => void
  /** One-shot payload: the exact `{{key}}` a user just clicked from an unresolved-variable
   * error (e.g. the Workflow pre-flight block, P0-5) — opens the panel on the Project tab,
   * auto-expands the governing environment, and pre-fills a ready-to-type row for this key.
   * Cleared by the consumer once acted on, so re-opening the panel manually doesn't re-trigger it. */
  pendingVariableKeyToFocus: string | null
  /** `projectId` is the *owning* project of whatever raised the error (e.g. a Workflow's own
   * `project_id`) — not necessarily the sidebar's currently-selected project. `selectedProjectId`
   * is independent runtime state (not persisted, driven by whichever tab was last focused), so
   * without this the panel can silently open on the wrong project's Project tab and show zero
   * environments, exactly the ambiguity P0-6 already found and fixed for the Run dialog's own
   * environment label — this closes the same gap for the Variables panel destination. */
  focusVariablesPanelOnKey: (key: string, projectId: string, environmentId?: string) => void
  /** The environment `pendingVariableKeyToFocus` lives in, when the caller knows it (a
   *  Search everywhere variable result) — the Project tab expands that environment instead of
   *  the governing one. Cleared with the key. */
  pendingVariableEnvironmentIdToFocus: string | null
  clearPendingVariableKeyToFocus: () => void
  /** One-shot: a Global variable's key picked in Search everywhere — opens the panel on the
   *  Global tab, where `GlobalTab` scrolls to that row, focuses it and clears this. */
  pendingGlobalVariableKeyToFocus: string | null
  focusGlobalVariable: (key: string) => void
  clearPendingGlobalVariableKeyToFocus: () => void
  /** One-shot: a personal override to jump to (a Project tab row's **Use my own value** or
   *  **Overridden by you**) — opens the panel on the Global tab, where `GlobalTab` focuses that
   *  override's value field and clears this. `environmentId` null = the all-environments one. */
  pendingOverrideToFocus: { key: string; environmentId: string | null } | null
  focusVariableOverride: (key: string, environmentId: string | null) => void
  clearPendingOverrideToFocus: () => void
}

interface EnvironmentState {
  /** ID of the currently selected environment — pure UI selection state. */
  activeEnvironmentId: string | null
  setActiveEnvironment: (id: string | null) => void
  /** True once the user has confirmed a write Send or a Workflow Run against a
   * production-like environment (UX-env-prod-send-unguarded) — asked once per login session,
   * so it lives only in memory and `loadUIStoreForUser`/`clearSessionOnLogout` reset it. */
  productionRunConfirmed: boolean
  confirmProductionRun: () => void
}

// ── Chain Rule State ──────────────────────────────────────────────────────────

interface ChainRuleState {
  /** Per-tab extraction rules, keyed by tabId. */
  chainRules: Record<string, ChainRule[]>

  addChainRule: (tabId: string) => void
  addChainRuleFromTemplate: (tabId: string, template: Omit<ChainRule, 'id'>) => void
  updateChainRule: (tabId: string, id: string, patch: Partial<Omit<ChainRule, 'id'>>) => void
  removeChainRule: (tabId: string, id: string) => void
}

// ── Combined store ────────────────────────────────────────────────────────────

/** The saved Anime effects level, read once when the store is created. */
const initialAnimeLevel = readAnimeLevel()

export const useUIStore = create<UIState & TabState & RequestState & VariableState & EnvironmentState & ChainRuleState & ScenarioDraftState>((set, get) => ({
  // ── UI ──────────────────────────────────────────────────────────────────────
  sidebarOpen: true,
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),

  selectedProjectId: _restoreSelectedProject(_activeUserId, _restoredTabs.openTabs, _restoredTabs.activeTabId),
  setSelectedProject: (id) => set({ selectedProjectId: id }),

  theme: _storedTheme,
  toggleTheme: () => {
    set((s) => {
      const next: 'dark' | 'light' = s.theme === 'dark' ? 'light' : 'dark'
      localStorage.setItem('theme', next)
      document.documentElement.classList.toggle('dark', next === 'dark')
      return { theme: next }
    })
  },

  animeLevel: initialAnimeLevel,
  setAnimeLevel: (level) => {
    writeAnimeLevel(level)
    set({ animeLevel: level })
  },
  animeSound: readAnimeSound(),
  setAnimeSound: (on) => {
    writeAnimeSound(on)
    set({ animeSound: on })
  },
  animeVolume: readAnimeVolume(),
  setAnimeVolume: (volume) => {
    writeAnimeVolume(volume)
    set({ animeVolume: Math.min(100, Math.max(0, Math.round(volume))) })
  },
  animeTune: readAnimeTune(),
  setAnimeTune: (tune) => {
    writeAnimeTune(tune)
    set({ animeTune: tune })
  },
  greenStreaks: {},
  setGreenStreak: (suiteId, count) => set((s) => ({ greenStreaks: { ...s.greenStreaks, [suiteId]: count } })),

  previewTabs: readPreviewTabs(),
  setPreviewTabs: (on) => {
    writePreviewTabs(on)
    set({ previewTabs: on })
  },

  sessionOverrides: {},
  setSessionOverride: (key, value) =>
    set((s) => ({ sessionOverrides: { ...s.sessionOverrides, [key]: value } })),
  clearSessionOverride: (key) =>
    set((s) => {
      const next = { ...s.sessionOverrides }
      delete next[key]
      return { sessionOverrides: next }
    }),
  clearAllSessionOverrides: () => set({ sessionOverrides: {} }),

  variablesPanelWidth: _storedVariablesPanelWidth,
  setVariablesPanelWidth: (width) => {
    localStorage.setItem('variablesPanelWidth', String(width))
    set({ variablesPanelWidth: width })
  },

  sidebarWidth: _storedSidebarWidth,
  setSidebarWidth: (width) => {
    localStorage.setItem('sidebarWidth', String(width))
    set({ sidebarWidth: width })
  },

  compareEnvironments: _readCompareEnvironments(),
  setCompareEnvironment: (projectId, environmentId) =>
    set((s) => {
      const compareEnvironments = { ...s.compareEnvironments, [projectId]: environmentId }
      localStorage.setItem(COMPARE_ENVIRONMENTS_KEY, JSON.stringify(compareEnvironments))
      return { compareEnvironments }
    }),

  requestResponseSplit: _storedRequestResponseSplit,
  setRequestResponseSplit: (px) => {
    if (px === null) localStorage.removeItem('postboy:request-response-split')
    else localStorage.setItem('postboy:request-response-split', String(px))
    set({ requestResponseSplit: px })
  },

  fieldColumnWidths: _readFieldColumnWidths(),
  setFieldColumnWidth: (side, column, px) =>
    set((s) => {
      const sideWidths = { ...s.fieldColumnWidths[side] }
      if (px === null) delete sideWidths[column]
      else sideWidths[column] = px
      const fieldColumnWidths = { ...s.fieldColumnWidths, [side]: sideWidths }
      localStorage.setItem(FIELD_COLUMN_WIDTHS_KEY, JSON.stringify(fieldColumnWidths))
      return { fieldColumnWidths }
    }),

  sidebarSearchTrigger: 0,
  triggerSidebarSearch: () => set((s) => ({ sidebarSearchTrigger: s.sidebarSearchTrigger + 1 })),

  sidebarFilterQueries: {},
  setSidebarFilterQuery: (projectId, query) =>
    set((s) => {
      if ((s.sidebarFilterQueries[projectId] ?? '') === query) return s
      const sidebarFilterQueries = { ...s.sidebarFilterQueries }
      if (query === '') delete sidebarFilterQueries[projectId]
      else sidebarFilterQueries[projectId] = query
      return { sidebarFilterQueries }
    }),

  sidebarReadinessFilters: {},
  setSidebarReadinessFilter: (projectId, filter) =>
    set((s) => {
      const current = s.sidebarReadinessFilters[projectId]
      if (filter === null) {
        if (!current) return s
        const sidebarReadinessFilters = { ...s.sidebarReadinessFilters }
        delete sidebarReadinessFilters[projectId]
        return { sidebarReadinessFilters }
      }
      if (
        current &&
        current.label === filter.label &&
        current.capped === filter.capped &&
        current.ids.length === filter.ids.length &&
        current.ids.every((id, i) => id === filter.ids[i])
      ) {
        return s
      }
      return { sidebarReadinessFilters: { ...s.sidebarReadinessFilters, [projectId]: filter } }
    }),

  commandPaletteTrigger: 0,
  triggerCommandPalette: () => set((s) => ({ commandPaletteTrigger: s.commandPaletteTrigger + 1 })),

  sendActiveRequestTrigger: 0,
  sendActiveRequestTabId: null,
  triggerSendActiveRequest: (tabId) =>
    set((s) => ({ sendActiveRequestTrigger: s.sendActiveRequestTrigger + 1, sendActiveRequestTabId: tabId })),
  handledSendActiveRequestTrigger: 0,
  markSendActiveRequestTriggerHandled: (trigger) => set({ handledSendActiveRequestTrigger: trigger }),

  validationTabRequest: null,
  requestValidationTab: (tabId) =>
    set((s) => ({ validationTabRequest: { tabId, n: (s.validationTabRequest?.n ?? 0) + 1 } })),
  extractRequest: null,
  requestExtract: (tabId) =>
    set((s) => ({ extractRequest: { tabId, n: (s.extractRequest?.n ?? 0) + 1 } })),

  urlBarFocusTrigger: 0,
  triggerUrlBarFocus: () => set((s) => ({ urlBarFocusTrigger: s.urlBarFocusTrigger + 1 })),

  pendingUrlBarFocusTabId: null,
  setPendingUrlBarFocusTabId: (tabId) => set({ pendingUrlBarFocusTabId: tabId }),

  activeScenarioSuiteId: null,
  setActiveScenarioSuiteId: (id) => set({ activeScenarioSuiteId: id }),

  scenarioPanelTrigger: 0,
  triggerScenarioPanel: () => set((s) => ({ scenarioPanelTrigger: s.scenarioPanelTrigger + 1 })),

  runActiveScenarioSuiteTrigger: 0,
  // UX-workflow-run-shortcut-target — the workflow on screen wins over the last one picked in the
  // sidebar or palette, so the shortcut never fires another workflow's requests. An unsaved
  // workflow tab matches no suite, so the press does nothing rather than run a different one.
  triggerRunActiveScenarioSuite: () =>
    set((s) => {
      const activeTab = s.openTabs.find((t) => t.id === s.activeTabId)
      return {
        runActiveScenarioSuiteTrigger: s.runActiveScenarioSuiteTrigger + 1,
        runScenarioSuiteTargetId: activeTab?.type === 'scenario' ? activeTab.id : s.activeScenarioSuiteId,
      }
    }),
  runScenarioSuiteTargetId: null,
  handledRunActiveScenarioSuiteTrigger: 0,
  markRunActiveScenarioSuiteTriggerHandled: (trigger) => set({ handledRunActiveScenarioSuiteTrigger: trigger }),

  openScenarioSuiteTrigger: 0,
  triggerOpenScenarioSuite: () => set((s) => ({ openScenarioSuiteTrigger: s.openScenarioSuiteTrigger + 1 })),

  curlImportDialogOpen: false,
  setCurlImportDialogOpen: (open) => set({ curlImportDialogOpen: open }),

  isCreatingProject: false,
  // The new-project form sits in the sidebar, which full screen hides, so opening it leaves full screen first.
  setIsCreatingProject: (creating) => set((s) => (creating ? { isCreatingProject: true, responseFullScreen: _leaveActiveFullScreen(s) } : { isCreatingProject: false })),

  shortcutsDialogTrigger: 0,
  triggerShortcutsDialog: () => set((s) => ({ shortcutsDialogTrigger: s.shortcutsDialogTrigger + 1 })),

  postmanWordsDialogTrigger: 0,
  triggerPostmanWordsDialog: () => set((s) => ({ postmanWordsDialogTrigger: s.postmanWordsDialogTrigger + 1 })),

  importEntrypointTrigger: 0,
  triggerImportEntrypoint: () => set((s) => ({ importEntrypointTrigger: s.importEntrypointTrigger + 1 })),

  newEndpointTrigger: 0,
  triggerNewEndpoint: () => set((s) => ({ newEndpointTrigger: s.newEndpointTrigger + 1 })),
  pendingNewFolderProjectId: null,
  // The sidebar is only hidden in full screen, so the request leaves it first: the new row must be visible.
  requestNewFolder: (projectId) => set((s) => ({ pendingNewFolderProjectId: projectId, responseFullScreen: _leaveActiveFullScreen(s) })),
  clearPendingNewFolder: () => set({ pendingNewFolderProjectId: null }),

  // ── Tabs ─────────────────────────────────────────────────────────────────────
  openTabs: _restoredTabs.openTabs,
  activeTabId: _restoredTabs.activeTabId,
  split: readPersistedSplit(_activeUserId, _restoredTabs.openTabs, _restoredTabs.activeTabId),
  splitTab: (tabId, direction) => {
    const { split, openTabs } = get()
    const next = splitOffTab(split, openTabs, tabId, direction)
    if (next === split) return
    _persistTabs(openTabs, tabId)
    set({ split: next, activeTabId: tabId })
  },
  moveTabToPane: (tabId, pane) => {
    const { split, openTabs } = get()
    const next = moveTabIntoPane(split, tabId, pane)
    if (next === split) return
    _persistTabs(openTabs, tabId)
    set({ split: next, activeTabId: tabId })
  },
  setSplitRatio: (ratio) => {
    const { split } = get()
    if (split === null) return
    const next = clampSplitRatio(ratio)
    if (next !== split.ratio) set({ split: { ...split, ratio: next } })
  },
  tabViewModes: {},
  setTabViewMode: (tabId, mode) => set((s) => ({ tabViewModes: { ...s.tabViewModes, [tabId]: mode } })),
  recentEndpoints: _restoredRecents,

  recordRecentEndpoint: (entry) => {
    const deduped = get().recentEndpoints.filter((r) => r.endpointId !== entry.endpointId)
    const next = [entry, ...deduped].slice(0, RECENTS_CAP)
    _persistRecents(next)
    set({ recentEndpoints: next })
  },

  recentSends: _restoredSends,

  recordRecentSend: (send) => {
    const deduped = get().recentSends.filter((r) => r.id !== send.id)
    const next = [send, ...deduped].slice(0, RECENT_SENDS_CAP)
    _persistSends(next)
    set({ recentSends: next })
  },

  pendingSendLoad: null,
  setPendingSendLoad: (load) => set({ pendingSendLoad: load }),

  favoriteEndpoints: _restoredFavorites,

  toggleFavoriteEndpoint: (entry) => {
    const current = get().favoriteEndpoints
    const isFavorited = current.some((f) => f.endpointId === entry.endpointId)
    const next = isFavorited
      ? current.filter((f) => f.endpointId !== entry.endpointId)
      : [...current, entry]
    _persistFavorites(next)
    set({ favoriteEndpoints: next })
  },

  recentSearchQueries: _restoredRecentSearches,

  recordRecentSearchQuery: (query) => {
    const trimmed = query.trim()
    if (!trimmed) return
    const deduped = get().recentSearchQueries.filter((q) => q.toLowerCase() !== trimmed.toLowerCase())
    const next = [trimmed, ...deduped].slice(0, RECENT_SEARCHES_CAP)
    _persistRecentSearches(next)
    set({ recentSearchQueries: next })
  },

  contractHealthLastViewedAt: _restoredContractHealthLastViewed,

  markContractHealthViewed: (projectId) => {
    const next = { ...get().contractHealthLastViewedAt, [projectId]: new Date().toISOString() }
    _persistContractHealthLastViewed(next)
    set({ contractHealthLastViewedAt: next })
  },

  activeProjectSettingsSubTab: {},

  setProjectSettingsSubTab: (tabId, subTab) => {
    set((s) => ({ activeProjectSettingsSubTab: { ...s.activeProjectSettingsSubTab, [tabId]: subTab } }))
  },

  pendingBaseUrlFocusProjectId: null,
  requestBaseUrlFocus: (projectId) =>
    set((s) => ({
      activeProjectSettingsSubTab: { ...s.activeProjectSettingsSubTab, [projectId]: 'overview' },
      pendingBaseUrlFocusProjectId: projectId,
    })),
  clearPendingBaseUrlFocus: () => set({ pendingBaseUrlFocusProjectId: null }),

  openTab: (tab) => {
    const { openTabs, selectedProjectId } = get()
    const existing = openTabs.find((t) => t.id === tab.id)
    if (existing) {
      _persistTabs(openTabs, existing.id)
      set({ activeTabId: existing.id, selectedProjectId: existing.projectId || selectedProjectId })
      return
    }
    const next = [...openTabs, tab]
    _persistTabs(next, tab.id)
    set({ openTabs: next, activeTabId: tab.id, selectedProjectId: tab.projectId || selectedProjectId })
  },

  openPreviewTab: (tab) => {
    if (!get().previewTabs) return get().openTab(tab)
    const { openTabs, selectedProjectId } = get()
    const existing = openTabs.find((t) => t.id === tab.id)
    if (existing) {
      _persistTabs(openTabs, existing.id)
      set({ activeTabId: existing.id, selectedProjectId: existing.projectId || selectedProjectId })
      return
    }
    const previewTab: WorkspaceTab = { ...tab, preview: true }
    const previewIdx = openTabs.findIndex((t) => t.preview)
    const next = previewIdx === -1
      ? [...openTabs, previewTab]
      : openTabs.map((t, i) => (i === previewIdx ? previewTab : t))
    _persistTabs(next, tab.id)
    set({ openTabs: next, activeTabId: tab.id, selectedProjectId: tab.projectId || selectedProjectId })
  },

  pinTab: (id) => {
    const { openTabs, activeTabId } = get()
    if (!openTabs.some((t) => t.id === id && t.preview)) return
    const next = openTabs.map((t) => (t.id === id ? { ...t, preview: false } : t))
    _persistTabs(next, activeTabId)
    set({ openTabs: next })
  },

  reorderTabs: (fromId, toId) => {
    const { openTabs, activeTabId } = get()
    const from = openTabs.findIndex((t) => t.id === fromId)
    const to = openTabs.findIndex((t) => t.id === toId)
    if (from === -1 || to === -1 || from === to) return
    const next = [...openTabs]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved.preview ? { ...moved, preview: false } : moved)
    _persistTabs(next, activeTabId)
    set({ openTabs: next })
  },

  recentlyClosed: [],

  reopenClosedTab: () => {
    const { recentlyClosed, openTabs, selectedProjectId } = get()
    // A tab that is open again by another route (e.g. its endpoint was clicked) is dropped.
    const rest = [...recentlyClosed]
    let entry: ClosedTab | undefined
    while ((entry = rest.pop()) && openTabs.some((t) => t.id === entry!.tab.id)) { /* skip */ }
    if (!entry) {
      set({ recentlyClosed: rest })
      return
    }
    const tab = { ...entry.tab, preview: false }
    const at = Math.min(entry.index, openTabs.length)
    const next = [...openTabs.slice(0, at), tab, ...openTabs.slice(at)]
    _persistTabs(next, tab.id)
    set({
      openTabs: next,
      activeTabId: tab.id,
      selectedProjectId: tab.projectId || selectedProjectId,
      recentlyClosed: rest,
    })
  },

  closeTab: (id, opts) => {
    const { openTabs, activeTabId } = get()
    const idx = openTabs.findIndex((t) => t.id === id)
    if (idx === -1) return

    const next = openTabs.filter((t) => t.id !== id)
    let nextActiveId = activeTabId

    if (activeTabId === id) {
      // Prefer the tab to the right; fall back to left; null when none remain
      // With a split open the successor comes from the closing tab's own pane, so focus stays in it; the
      // other pane's tabs are the fallback only when that pane has no tab left.
      const split = get().split
      const paneTabs = split === null ? [] : tabsOfPane(openTabs, split, paneOfTab(split, id))
      const pIdx = paneTabs.findIndex((t) => t.id === id)
      const paneRest = paneTabs.filter((t) => t.id !== id)
      const successor = paneRest[pIdx] ?? paneRest[pIdx - 1] ?? next[idx] ?? next[idx - 1] ?? null
      nextActiveId = successor?.id ?? null
    }

    // Deliberately does NOT clear an unsaved requestDrafts/chainRules/bodyModes/formRows/
    // disabledProjectHeaders for this tab id (2026-08-20 UX audit P1-2) — an endpoint
    // tab's id is the endpoint's own id (stable across opens), so keeping this
    // in-memory editing state around lets a dirty method/URL/body/header edit survive
    // closing the tab and come back exactly as left when the same endpoint is reopened
    // in the same session, instead of being silently discarded. Only execution/response
    // state (not an edit the user made) is cleared, matching prior behavior. scenarioDrafts
    // follows the same rule for Workflow tabs (P2-7) — an in-progress edit survives closing
    // and reopening the same Workflow's tab.
    // An endpoint tab with nothing unsaved reopens from the endpoint: its request draft equals
    // the saved state, except for what Save never writes, a source-managed endpoint's method,
    // path and query keys tried in Send (ADR 038 §2, F24-RUN), which reopening resets.
    const closing = openTabs[idx]
    const remember = opts?.remember !== false
    // An app-driven close also drops the tab's own entry, so a stale copy can't be reopened.
    const recentlyClosed = remember
      ? [...get().recentlyClosed, { tab: closing, index: idx }].slice(-RECENTLY_CLOSED_CAP)
      : get().recentlyClosed.filter((c) => c.tab.id !== id)
    const { requestDrafts, queryParamDrafts, pathParamDrafts, saveStatus } = get()
    const reseed = closing.type === 'endpoint' && saveStatus[id] === 'saved'
      ? {
          requestDrafts: _without(requestDrafts, id),
          queryParamDrafts: _without(queryParamDrafts, id),
          pathParamDrafts: _without(pathParamDrafts, id),
        }
      : {}
    useExecutionStore.getState().clearTab(id)
    _persistTabs(next, nextActiveId)

    set({
      openTabs: next,
      activeTabId: nextActiveId,
      selectedProjectId: _projectIdForTab(next, nextActiveId) || get().selectedProjectId,
      ...reseed,
      recentlyClosed,
      // A reopened History tab starts as recorded.
      historySendModes: _without(get().historySendModes, id),
      historyAuthModes: _without(get().historyAuthModes, id),
      responseFullScreen: _without(get().responseFullScreen, id),
      pendingUrlBarFocusTabId: get().pendingUrlBarFocusTabId === id ? null : get().pendingUrlBarFocusTabId,
    })
  },

  setActiveTab: (id) => {
    const { openTabs, selectedProjectId } = get()
    _persistTabs(openTabs, id)
    set({ activeTabId: id, selectedProjectId: _projectIdForTab(openTabs, id) || selectedProjectId })
  },

  clearProjectTabs: (projectId) => {
    const { openTabs, activeTabId } = get()
    const remaining = openTabs.filter((t) => t.projectId !== projectId)
    const nextActiveId = remaining.find((t) => t.id === activeTabId)?.id ?? remaining[0]?.id ?? null
    _persistTabs(remaining, nextActiveId)
    const removedIds = new Set(openTabs.filter((t) => t.projectId === projectId).map((t) => t.id))
    set({
      openTabs: remaining,
      activeTabId: nextActiveId,
      responseFullScreen: Object.fromEntries(Object.entries(get().responseFullScreen).filter(([id]) => !removedIds.has(id))),
    })
  },

  closeEndpointTabs: (endpointId) => {
    const ids = get().openTabs
      .filter((t) => t.id === endpointId || (t.type === 'example' && t.endpointId === endpointId) || (t.type === 'history' && t.endpointId === endpointId))
      .map((t) => t.id)
    for (const id of ids) get().closeTab(id, { remember: false })
    // A deleted endpoint's tabs can't come back.
    set({ recentlyClosed: get().recentlyClosed.filter((c) => c.tab.id !== endpointId && c.tab.endpointId !== endpointId) })
  },

  reconcileTabsWithProjects: (validProjectIds) => {
    const { openTabs, activeTabId, selectedProjectId, requestDrafts } = get()
    const validIds = new Set(validProjectIds)
    const next = openTabs.filter((t) => t.projectId === '' || validIds.has(t.projectId))
    // A remembered last project that was deleted (or belongs to another account) is dropped.
    const unverified = _unverifiedLastProjectId
    _unverifiedLastProjectId = null
    if (next.length === openTabs.length) {
      if (unverified && selectedProjectId === unverified && !validIds.has(unverified)) set({ selectedProjectId: null })
      return
    }

    const removedIds = openTabs.filter((t) => !next.includes(t)).map((t) => t.id)
    const nextActiveId = next.find((t) => t.id === activeTabId)?.id ?? next[0]?.id ?? null

    const nextDrafts = { ...requestDrafts }
    const nextChainRules = { ...get().chainRules }
    const nextBodyModes = { ...get().bodyModes }
    const nextFormRows = { ...get().formRows }
    const nextUrlencodedRows = { ...get().urlencodedRows }
    const nextMultipartRows = { ...get().multipartRows }
    const nextDisabledProjectHeaders = { ...get().disabledProjectHeaders }
    const nextBaseUrlDisabled = { ...get().baseUrlDisabled }
    const nextHistorySendModes = { ...get().historySendModes }
    const nextHistoryAuthModes = { ...get().historyAuthModes }
    const nextResponseFullScreen = { ...get().responseFullScreen }
    const nextScenarioDrafts = { ...get().scenarioDrafts }
    const nextScenarioTabViewMode = { ...get().activeScenarioTabViewMode }
    const nextPendingScenarioSeed = { ...get().pendingScenarioSeed }
    const nextProjectSettingsSubTab = { ...get().activeProjectSettingsSubTab }
    const nextQueryParamDrafts = { ...get().queryParamDrafts }
    const nextPathParamDrafts = { ...get().pathParamDrafts }
    const nextAuthDrafts = { ...get().authDrafts }
    const nextSaveStatus = { ...get().saveStatus }
    const nextDraftChanges = { ...get().draftChanges }
    for (const id of removedIds) {
      delete nextDrafts[id]
      delete nextChainRules[id]
      delete nextBodyModes[id]
      delete nextFormRows[id]
      delete nextUrlencodedRows[id]
      delete nextMultipartRows[id]
      delete nextDisabledProjectHeaders[id]
      delete nextBaseUrlDisabled[id]
      delete nextHistorySendModes[id]
      delete nextHistoryAuthModes[id]
      delete nextResponseFullScreen[id]
      delete nextScenarioDrafts[id]
      delete nextScenarioTabViewMode[id]
      delete nextPendingScenarioSeed[id]
      delete nextProjectSettingsSubTab[id]
      delete nextQueryParamDrafts[id]
      delete nextPathParamDrafts[id]
      delete nextAuthDrafts[id]
      delete nextSaveStatus[id]
      delete nextDraftChanges[id]
      useExecutionStore.getState().clearTab(id)
    }

    _persistTabs(next, nextActiveId)
    set({
      openTabs: next,
      activeTabId: nextActiveId,
      selectedProjectId: validIds.has(selectedProjectId ?? '')
        ? selectedProjectId
        : _projectIdForTab(next, nextActiveId),
      requestDrafts: nextDrafts,
      chainRules: nextChainRules,
      bodyModes: nextBodyModes,
      formRows: nextFormRows,
      urlencodedRows: nextUrlencodedRows,
      multipartRows: nextMultipartRows,
      disabledProjectHeaders: nextDisabledProjectHeaders,
      baseUrlDisabled: nextBaseUrlDisabled,
      historySendModes: nextHistorySendModes,
      historyAuthModes: nextHistoryAuthModes,
      responseFullScreen: nextResponseFullScreen,
      scenarioDrafts: nextScenarioDrafts,
      activeScenarioTabViewMode: nextScenarioTabViewMode,
      pendingScenarioSeed: nextPendingScenarioSeed,
      activeProjectSettingsSubTab: nextProjectSettingsSubTab,
      queryParamDrafts: nextQueryParamDrafts,
      pathParamDrafts: nextPathParamDrafts,
      authDrafts: nextAuthDrafts,
      saveStatus: nextSaveStatus,
      draftChanges: nextDraftChanges,
      // A removed project's tabs can't come back (and pruning never adds to the reopen stack).
      recentlyClosed: get().recentlyClosed.filter((c) => c.tab.projectId === '' || validIds.has(c.tab.projectId)),
    })
  },

  openScratchpad: () => {
    const { openTabs, requestDrafts, authDrafts } = get()
    // A closed quick request keeps what was typed (Reopen closed tab brings it back), so its id is not taken again.
    const taken = openTabs.some((t) => t.id === 'scratchpad') || 'scratchpad' in requestDrafts
      || 'scratchpad' in authDrafts || 'scratchpad' in useExecutionStore.getState().tabs
    const id = taken ? `scratchpad-${crypto.randomUUID()}` : 'scratchpad'
    const next: WorkspaceTab[] = [...openTabs, { type: 'scratchpad', id, endpointId: '', projectId: '' }]
    _persistTabs(next, id)
    set({ openTabs: next, activeTabId: id, requestDrafts: { ...requestDrafts, [id]: { method: 'GET', url: '', headers: [], body: '' } } })
    return id
  },

  // ── Request State ─────────────────────────────────────────────────────────────
  requestDrafts: _restoredDrafts.requestDrafts,
  disabledProjectHeaders: {},

  toggleDisabledProjectHeader: (tabId, headerId) => {
    set((s) => {
      const current = s.disabledProjectHeaders[tabId] ?? []
      const next = current.includes(headerId)
        ? current.filter((id) => id !== headerId)
        : [...current, headerId]
      return { disabledProjectHeaders: { ...s.disabledProjectHeaders, [tabId]: next } }
    })
  },

  applyRequestPatch: (tabId, patch) => {
    set((s) => {
      const draft = s.requestDrafts[tabId]
      if (!draft) return {}
      const { pathParams, bodyMode, formRows, urlencodedRows, multipartRows, method, url, headers, body } = patch
      // The Binary body's file row shares this list but is not part of a Form-data change: Undo keeps it.
      let nextRows = multipartRows !== undefined
        ? [...multipartRows.filter((r) => r.kind !== 'binary'), ...(s.multipartRows[tabId] ?? []).filter((r) => r.kind === 'binary')]
        : undefined
      // A Binary body Undo brings back the recorded file name (no file picked); the same file keeps its row.
      if (body !== undefined && (bodyMode ?? s.bodyModes[tabId]) === 'binary') {
        const rows = nextRows ?? s.multipartRows[tabId] ?? []
        const recorded = parseBinaryBody(body)
        if ((binaryRowOf(rows)?.fileName ?? '') !== (recorded.fileName ?? '')) {
          nextRows = [...rows.filter((r) => r.kind !== 'binary'), recorded]
        }
      }
      return {
        requestDrafts: {
          ...s.requestDrafts,
          [tabId]: {
            ...draft,
            ...(method !== undefined && method !== null ? { method: method as RequestDraft['method'] } : {}),
            ...(url !== undefined ? { url } : {}),
            ...(headers !== undefined ? { headers } : {}),
            ...(body !== undefined ? { body } : {}),
          },
        },
        ...(pathParams !== undefined ? { pathParamDrafts: { ...s.pathParamDrafts, [tabId]: pathParams } } : {}),
        ...(bodyMode !== undefined ? { bodyModes: { ...s.bodyModes, [tabId]: bodyMode } } : {}),
        ...(formRows !== undefined ? { formRows: { ...s.formRows, [tabId]: formRows } } : {}),
        ...(urlencodedRows !== undefined ? { urlencodedRows: { ...s.urlencodedRows, [tabId]: urlencodedRows } } : {}),
        ...(nextRows !== undefined ? { multipartRows: { ...s.multipartRows, [tabId]: nextRows } } : {}),
      }
    })
  },

  baseUrlDisabled: {},
  toggleBaseUrlDisabled: (tabId) => {
    set((s) => ({ baseUrlDisabled: { ...s.baseUrlDisabled, [tabId]: !s.baseUrlDisabled[tabId] } }))
  },

  historySendModes: {},
  setHistorySendMode: (tabId, mode) => {
    set((s) => ({ historySendModes: { ...s.historySendModes, [tabId]: mode } }))
  },
  historyAuthModes: {},
  setHistoryAuthMode: (tabId, mode) => {
    set((s) => ({ historyAuthModes: { ...s.historyAuthModes, [tabId]: mode } }))
  },

  responseFullScreen: {},
  setResponseFullScreen: (tabId, on) => {
    set((s) => ({ responseFullScreen: on ? { ...s.responseFullScreen, [tabId]: true } : _leaveFullScreen(s, tabId) }))
  },
  responseSideMenuOpen: true,
  setResponseSideMenuOpen: (open) => set({ responseSideMenuOpen: open }),
  responseSideMenuWidth: _storedResponseSideMenuWidth,
  setResponseSideMenuWidth: (width) => {
    localStorage.setItem('responseSideMenuWidth', String(width))
    set({ responseSideMenuWidth: width })
  },

  initDraft: (tabId, defaults) => {
    const state = get()
    const patch: DraftSeedPatch & Partial<Pick<RequestState, 'activeSubTab'>> =
      buildDraftSeedPatch(tabId, defaults, state, { force: false })
    _seedServerValues = { ..._seedServerValues, [tabId]: defaults }
    // A restored draft's blanked secrets that were the endpoint's own values come back from the server.
    const marks = _pendingRedactionMarks[tabId]
    if (marks) {
      Object.assign(patch, refillRedacted(tabId, marks, defaults, { ...state, ...patch }))
      _pendingRedactionMarks = _without(_pendingRedactionMarks, tabId)
    }
    if (defaults.updatedAt && !state.draftSeedVersion[tabId]) {
      patch.draftSeedVersion = { ...state.draftSeedVersion, [tabId]: defaults.updatedAt }
    }
    // A tab's first open picks its request sub-tab from the method it opens with; after
    // that the user's own pick (or this default) stays, even if the method changes.
    if (!state.activeSubTab[tabId]) {
      const method = state.requestDrafts[tabId]?.method ?? defaults.method
      patch.activeSubTab = { ...state.activeSubTab, [tabId]: defaultRequestSubTab(method) }
    }
    if (Object.keys(patch).length > 0) set(patch)
  },

  draftSeedVersion: {},

  syncDraftFromServer: (tabId, defaults) => {
    const state = get()
    _seedServerValues = { ..._seedServerValues, [tabId]: defaults }
    // Never clobber in-progress edits — a bulk/external update (e.g. Project
    // Settings' "remove string from all endpoints") lands here, but a tab the user
    // is actively editing keeps its own state until the user saves or discards.
    if (state.saveStatus[tabId] === 'unsaved') return
    const knownVersion = state.draftSeedVersion[tabId]
    // A tab whose version was never recorded (a draft seeded by another path, e.g. a
    // pasted cURL's `replaceDraft`, or one restored before this tracking existed) is
    // *not* positive evidence of a server-side change — only a version that actually
    // differs from one we previously observed is. Learn the current version without
    // touching the draft; a genuine external update is still caught the next time
    // this runs and the version has moved on from what we just recorded.
    if (knownVersion === undefined) {
      if (!state.requestDrafts[tabId]) return
      set({ draftSeedVersion: { ...state.draftSeedVersion, [tabId]: defaults.updatedAt } })
      return
    }
    // No-op when this endpoint's data hasn't actually changed since the draft was
    // last seeded — every endpoint-list refetch (focus refetch, "Refresh all data")
    // would otherwise reseed every open tab's rows on each poll.
    if (knownVersion === defaults.updatedAt) return
    const patch = buildDraftSeedPatch(tabId, defaults, state, { force: true })
    patch.draftSeedVersion = { ...state.draftSeedVersion, [tabId]: defaults.updatedAt }
    set(patch)
  },

  markDraftSeeded: (tabId, updatedAt) => {
    set((s) => ({ draftSeedVersion: { ...s.draftSeedVersion, [tabId]: updatedAt } }))
  },

  queryParamDrafts: _restoredDrafts.queryParamDrafts,
  setQueryParamDraft: (tabId, rows) => {
    set((s) => ({ queryParamDrafts: { ...s.queryParamDrafts, [tabId]: rows } }))
  },

  pathParamDrafts: _restoredDrafts.pathParamDrafts,
  setPathParamDraft: (tabId, values) => {
    set((s) => ({ pathParamDrafts: { ...s.pathParamDrafts, [tabId]: values } }))
  },

  authDrafts: {},
  setAuthDraft: (tabId, authType, config) => {
    set((s) => ({
      authDrafts: { ...s.authDrafts, [tabId]: { authType, config } },
    }))
  },

  setDraftMethod: (tabId, method) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: { ...existing, method },
      },
    })
  },

  setDraftWaitSeconds: (tabId, waitSeconds) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return
    set({ requestDrafts: { ...requestDrafts, [tabId]: { ...existing, waitSeconds } } })
  },

  setDraftUrl: (tabId, url) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: { ...existing, url },
      },
    })
  },

  addHeader: (tabId) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return
    const newHeader: RequestHeader = {
      id: crypto.randomUUID(),
      key: '',
      value: '',
      enabled: true,
    }
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: { ...existing, headers: [...existing.headers, newHeader] },
      },
    })
  },

  removeHeader: (tabId, headerId) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: {
          ...existing,
          headers: existing.headers.filter((h) => h.id !== headerId),
        },
      },
    })
  },

  updateHeader: (tabId, headerId, patch) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: {
          ...existing,
          headers: existing.headers.map((h) =>
            h.id === headerId ? { ...h, ...patch } : h,
          ),
        },
      },
    })
  },

  setHeadersBulk: (tabId, headers) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: { ...existing, headers },
      },
    })
  },

  setDraftBody: (tabId, body) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: { ...existing, body },
      },
    })
  },

  formatDraftBody: (tabId) => {
    const { requestDrafts } = get()
    const existing = requestDrafts[tabId]
    if (!existing?.body) return
    try {
      const formatted = JSON.stringify(JSON.parse(existing.body), null, 2)
      set({
        requestDrafts: {
          ...requestDrafts,
          [tabId]: { ...existing, body: formatted },
        },
      })
    } catch {
      // Invalid JSON — leave the body untouched rather than surface a blocking error.
    }
  },

  loadExampleIntoDraft: (tabId, headers, body) => {
    const { requestDrafts, bodyModes, formRows, urlencodedRows } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return

    // Sync form/urlencoded rows: parse body to rows for whichever mode is currently
    // active, else clear both so the next mode-switch re-seeds from the new body
    // string (setBodyMode early-returns when rows.length > 0, so stale rows would
    // otherwise survive the example load).
    const currentMode = bodyModes[tabId] ?? 'form'
    let newFormRows: FormBodyRow[] = []
    let newUrlencodedRows: FormBodyRow[] = []
    if (currentMode === 'form' && body.trim()) {
      newFormRows = parseJsonBodyToFormRows(body) ?? []
    } else if (currentMode === 'urlencoded' && body.trim()) {
      // An Example's body is stored as a JSON object even for a urlencoded endpoint
      // (e.g. a Postman-imported urlencoded example) — map that object onto rows and
      // write the draft body as the equivalent a=b string. Only a genuine a=b string
      // goes through parseFormBody, which would otherwise make the whole JSON blob one key.
      let parsed: unknown = null
      try { parsed = JSON.parse(body) } catch { /* not JSON — an a=b string */ }
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        newUrlencodedRows = Object.entries(parsed as Record<string, unknown>).map(([key, val]) => ({
          id: crypto.randomUUID(),
          key,
          value: val === null || val === undefined ? '' : String(val),
          enabled: true,
        }))
        body = serializeUrlencodedRowsToBody(newUrlencodedRows)
      } else {
        newUrlencodedRows = parseFormBody(body)
          .filter((p) => p.key)
          .map((p) => ({ id: crypto.randomUUID(), key: p.key, value: p.value, enabled: true }))
      }
    }

    // A body the Form rows can't hold (text, a list, templated JSON) would be dropped on
    // Send, so it opens in Raw, the only mode that sends it unchanged.
    const nextBodyModes = currentMode === 'form' && defaultBodyMode(body) === 'raw'
      ? { ...bodyModes, [tabId]: 'raw' as const }
      : bodyModes
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: { ...existing, headers, body },
      },
      bodyModes: nextBodyModes,
      formRows: {
        ...formRows,
        [tabId]: newFormRows,
      },
      urlencodedRows: {
        ...urlencodedRows,
        [tabId]: newUrlencodedRows,
      },
    })
  },

  loadFromHistory: (tabId, entry, projectHeaderKeys = []) => {
    const { requestDrafts, formRows, urlencodedRows, bodyModes } = get()
    const existing = requestDrafts[tabId]
    if (!existing) return

    // A masked credential can't be sent as `[redacted]`. A header the tab's Auth adds now is left out (the
    // Auth tab sends its own token again); any other masked header (typed by hand, a pasted curl's
    // `X-API-Key`) stays as a turned-off row with an empty value, so the user sees it and types it again
    // instead of losing it unannounced (UX-scratchpad-auth-mask). A masked query parameter is left out.
    const authDraft = get().authDrafts[tabId]
    const authAdds = new Set(authInjectionKeys(authDraft?.authType, authDraft?.config, null, null).headers.map(normalizeHeaderKey))
    const headers: RequestHeader[] = Object.entries(entry.request.headers)
      .filter(([k, v]) => !projectHeaderKeys.includes(k) && !(v === REDACTED_HEADER_VALUE && authAdds.has(normalizeHeaderKey(k))))
      .map(([k, v]) => v === REDACTED_HEADER_VALUE
        ? { id: crypto.randomUUID(), key: k, value: '', enabled: false }
        : { id: crypto.randomUUID(), key: k, value: v, enabled: true })

    const body = entry.request.body ?? ''
    // A Form-data send comes back as Form-data rows: Text rows with their values, File rows with the
    // file name and no file ("Choose the file again"); a file still picked this session is found by its id.
    const parts = entry.request.multipart
    const binary = entry.request.binary
    const bodyMode = binary ? 'binary' : parts ? 'multipart' : defaultBodyMode(body)
    const multipart: MultipartRow[] = binary
      ? [{ ...newBinaryRow(binary.fileName), id: binary.fileId, fileSize: binary.size }]
      : (parts ?? []).map((p) => (p.kind === 'file'
        ? { id: p.fileId, key: p.name, value: '', enabled: true, kind: 'file' as const, fileName: p.fileName, fileSize: p.size }
        : { id: crypto.randomUUID(), key: p.name, value: p.value, enabled: true, kind: 'text' as const }))
    set({
      requestDrafts: {
        ...requestDrafts,
        [tabId]: { ...existing, url: dropRedactedQueryParams(entry.request.url), body, headers },
      },
      multipartRows: { ...get().multipartRows, [tabId]: multipart },
      bodyModes: { ...bodyModes, [tabId]: bodyMode },
      formRows: { ...formRows, [tabId]: bodyMode === 'form' ? parseJsonBodyToFormRows(body) ?? [] : [] },
      urlencodedRows: { ...urlencodedRows, [tabId]: [] },
    })
  },

  restoreDraftFromHistory: (tabId, restore) => {
    const state = get()
    const { requestDrafts, queryParamDrafts, pathParamDrafts, bodyModes, formRows, urlencodedRows } = state
    const existing = requestDrafts[tabId]
    // No draft yet (a tab opened straight from History): create one from the restore so
    // the load isn't a silent no-op. The hook builds "current" from the endpoint in this case.
    const nextRequestDrafts = { ...requestDrafts }
    nextRequestDrafts[tabId] = !existing
      ? { method: restore.method ?? 'GET', url: restore.url, headers: restore.headers, body: restore.body }
      : { ...existing, method: restore.method ?? existing.method, url: restore.url, headers: restore.headers, body: restore.body }
    set({
      requestDrafts: nextRequestDrafts,
      queryParamDrafts: { ...queryParamDrafts, [tabId]: restore.queryParams },
      pathParamDrafts: { ...pathParamDrafts, [tabId]: restore.pathParams },
      bodyModes: { ...bodyModes, [tabId]: restore.bodyMode },
      formRows: { ...formRows, [tabId]: restore.formRows },
      urlencodedRows: { ...urlencodedRows, [tabId]: restore.urlencodedRows },
      // A Form-data recording's rows; any other restore leaves the tab's own Form-data rows alone.
      ...(restore.multipartRows ? { multipartRows: { ...state.multipartRows, [tabId]: restore.multipartRows } } : {}),
    })
  },

  clearDraft: (tabId) => {
    const { requestDrafts, chainRules, bodyModes, formRows, urlencodedRows, multipartRows, queryParamDrafts, pathParamDrafts, authDrafts, saveStatus, draftChanges } = get()
    const nextMultipartRows = { ...multipartRows }
    delete nextMultipartRows[tabId]
    const nextDrafts = { ...requestDrafts }
    delete nextDrafts[tabId]
    const nextChainRules = { ...chainRules }
    delete nextChainRules[tabId]
    const nextBodyModes = { ...bodyModes }
    delete nextBodyModes[tabId]
    const nextFormRows = { ...formRows }
    delete nextFormRows[tabId]
    const nextUrlencodedRows = { ...urlencodedRows }
    delete nextUrlencodedRows[tabId]
    const nextQueryParamDrafts = { ...queryParamDrafts }
    delete nextQueryParamDrafts[tabId]
    const nextPathParamDrafts = { ...pathParamDrafts }
    delete nextPathParamDrafts[tabId]
    const nextAuthDrafts = { ...authDrafts }
    delete nextAuthDrafts[tabId]
    const nextSaveStatus = { ...saveStatus }
    delete nextSaveStatus[tabId]
    const nextDraftChanges = { ...draftChanges }
    delete nextDraftChanges[tabId]
    useExecutionStore.getState().clearTab(tabId)
    set({
      requestDrafts: nextDrafts,
      chainRules: nextChainRules,
      bodyModes: nextBodyModes,
      formRows: nextFormRows,
      urlencodedRows: nextUrlencodedRows,
      multipartRows: nextMultipartRows,
      queryParamDrafts: nextQueryParamDrafts,
      pathParamDrafts: nextPathParamDrafts,
      authDrafts: nextAuthDrafts,
      saveStatus: nextSaveStatus,
      draftChanges: nextDraftChanges,
    })
  },

  replaceDraft: (tabId, { multipart, binary, ...replacement }) => {
    const { requestDrafts, bodyModes, formRows, urlencodedRows, multipartRows } = get()
    // A cURL command says nothing about the Settings tab's wait, so the tab keeps the one it has.
    const draft = { waitSeconds: requestDrafts[tabId]?.waitSeconds, ...replacement }

    if (binary) {
      // A picked file is stored by the Binary row's id, so a pasted command naming the same file keeps the tab's row.
      const current = (multipartRows[tabId] ?? []).find((r) => r.kind === 'binary')
      const nextBinary = current && binary.fileName && current.fileName === binary.fileName ? current : binary
      // The Form-data rows stay beside the Binary row, as when the user switches the body to Binary.
      set((s) => ({
        // The row holds the file; the stored `{"file_name":…}` text would show up as a field in Fields.
        requestDrafts: { ...s.requestDrafts, [tabId]: { ...draft, body: '' } },
        bodyModes: { ...bodyModes, [tabId]: 'binary' },
        multipartRows: { ...multipartRows, [tabId]: [...(multipartRows[tabId] ?? []).filter((r) => r.kind !== 'binary'), nextBinary] },
        formRows: { ...formRows, [tabId]: [] },
        urlencodedRows: { ...urlencodedRows, [tabId]: [] },
      }))
      return
    }

    if (multipart) {
      set((s) => ({
        requestDrafts: { ...s.requestDrafts, [tabId]: draft },
        bodyModes: { ...bodyModes, [tabId]: 'multipart' },
        multipartRows: { ...multipartRows, [tabId]: replaceMultipartRows(multipartRows[tabId] ?? [], multipart) },
        formRows: { ...formRows, [tabId]: [] },
        urlencodedRows: { ...urlencodedRows, [tabId]: [] },
      }))
      return
    }

    // Same rule as loadExampleIntoDraft: a replaced draft's body is unrelated to
    // whatever rows were cached for this tab (e.g. cURL import/edit overwriting
    // the body wholesale) — re-parse into rows for whichever mode is currently
    // active, else just clear both so the next mode-switch re-derives from the new
    // body instead of silently keeping (or blanking, if cleared without reseeding)
    // stale rows.
    // A body that isn't Form-data moves a Form-data tab to Fields (or Raw), with none of its rows left behind.
    const storedMode = bodyModes[tabId] ?? 'form'
    const currentMode = storedMode === 'multipart' ? 'form' : storedMode
    let newFormRows: FormBodyRow[] = []
    let newUrlencodedRows: FormBodyRow[] = []
    if (currentMode === 'form' && draft.body.trim()) {
      newFormRows = parseJsonBodyToFormRows(draft.body) ?? []
    } else if (currentMode === 'urlencoded' && draft.body.trim()) {
      newUrlencodedRows = parseFormBody(draft.body)
        .filter((p) => p.key)
        .map((p) => ({ id: crypto.randomUUID(), key: p.key, value: p.value, enabled: true }))
    }

    // Same as loadExampleIntoDraft: a body the Form rows can't hold opens in Raw.
    const nextMode = currentMode === 'form' && defaultBodyMode(draft.body) === 'raw' ? 'raw' as const : currentMode
    const nextBodyModes = nextMode !== storedMode ? { ...bodyModes, [tabId]: nextMode } : bodyModes

    set((s) => ({
      ...(storedMode === 'multipart' && { multipartRows: { ...multipartRows, [tabId]: (multipartRows[tabId] ?? []).filter((r) => r.kind === 'binary') } }),
      requestDrafts: { ...s.requestDrafts, [tabId]: draft },
      bodyModes: nextBodyModes,
      formRows: { ...formRows, [tabId]: newFormRows },
      urlencodedRows: { ...urlencodedRows, [tabId]: newUrlencodedRows },
    }))
  },

  // ── Body form mode ─────────────────────────────────────────────────────────

  bodyModes: _restoredDrafts.bodyModes,
  formRows: _restoredDrafts.formRows,
  urlencodedRows: _restoredDrafts.urlencodedRows,
  multipartRows: _restoredDrafts.multipartRows,

  setBodyMode: (tabId, mode, dtoFields) => {
    const { requestDrafts, formRows, urlencodedRows, multipartRows, bodyModes } = get()
    const draft = requestDrafts[tabId]

    // The Binary body's row sits beside the Form-data rows, so each mode keeps its own across switches.
    if (mode === 'binary') {
      const rows = multipartRows[tabId] ?? []
      set((s) => ({
        bodyModes: { ...s.bodyModes, [tabId]: 'binary' },
        multipartRows: binaryRowOf(rows) ? s.multipartRows : { ...s.multipartRows, [tabId]: [...rows, newBinaryRow()] },
      }))
      return
    }

    if (mode === 'multipart') {
      if ((multipartRows[tabId] ?? []).some((r) => r.kind !== 'binary')) {
        set((s) => ({ bodyModes: { ...s.bodyModes, [tabId]: 'multipart' } }))
        return
      }
      // The Fields rows carry over as Text rows (a typed value as its text), so switching keeps the fields.
      const seeded: MultipartRow[] = (formRows[tabId] ?? [])
        .filter((r) => r.key.trim())
        .map((r) => ({ id: crypto.randomUUID(), key: r.key, value: formRowText(r), enabled: r.enabled, kind: 'text' as const }))
      if (seeded.length === 0 && dtoFields?.length) {
        seeded.push(...dtoFields.map((f) => ({ id: crypto.randomUUID(), key: f.name, value: f.default_value ?? '', enabled: true, kind: 'text' as const })))
      }
      set((s) => ({
        bodyModes: { ...s.bodyModes, [tabId]: 'multipart' },
        multipartRows: { ...s.multipartRows, [tabId]: [...seeded, ...(s.multipartRows[tabId] ?? [])] },
      }))
      return
    }

    if (mode === 'form') {
      const currentRows = formRows[tabId] ?? []
      // Coming back from Raw, the body text wins when the user changed it there (Form → Raw
      // wrote the rows' own JSON, so an unchanged text means the rows are still right). Text
      // that isn't a JSON object leaves the rows alone.
      // Rows that serialize to nothing (all disabled) wrote nothing, so Raw showed older text
      // that isn't an edit.
      const rowsJson = serializeFormRowsToJson(currentRows)
      const editedInRaw = bodyModes[tabId] === 'raw' && rowsJson !== '' &&
        draft !== undefined && parseJsonBodyToFormRows(draft.body) !== null &&
        draft.body !== rowsJson
      if (currentRows.length > 0 && !editedInRaw) {
        // Rows already exist — just switch mode without re-seeding
        set((s) => ({ bodyModes: { ...s.bodyModes, [tabId]: 'form' } }))
        return
      }
      // Try to parse raw body JSON into rows first
      let seededRows: FormBodyRow[] = parseJsonBodyToFormRows(draft?.body ?? '') ?? []
      // Fall back to DTO fields if JSON parse yielded nothing
      if (seededRows.length === 0 && dtoFields?.length) {
        seededRows = dtoFields.map((f) => ({
          id: crypto.randomUUID(),
          key: f.name,
          value: f.default_value ?? '',
          enabled: true,
        }))
      }
      set((s) => ({
        bodyModes: { ...s.bodyModes, [tabId]: 'form' },
        formRows: { ...s.formRows, [tabId]: seededRows },
      }))
      return
    }

    if (mode === 'urlencoded') {
      const currentRows = urlencodedRows[tabId] ?? []
      if (currentRows.length > 0) {
        // Rows already exist — just switch mode without re-seeding
        set((s) => ({ bodyModes: { ...s.bodyModes, [tabId]: 'urlencoded' } }))
        return
      }
      // The Form-data tab's Text rows carry over as Urlencoded rows, so the fields survive the switch.
      // Elsewhere an existing raw urlencoded body (`a=b&...`) is parsed — unless it is JSON (a Form-mode
      // draft keeps its JSON text) or a saved Form-data part list, which parsing would make one giant key.
      let seededRows: FormBodyRow[] = []
      if (bodyModes[tabId] === 'multipart') {
        seededRows = textRowsAsUrlencodedRows(multipartRows[tabId] ?? [])
      } else if (draft?.body.trim() && parseJsonBodyToFormRows(draft.body) === null &&
        parseMultipartRows(draft.body) === null) {
        const pairs = parseFormBody(draft.body).filter((p) => p.key)
        if (pairs.length > 0) {
          seededRows = pairs.map((p) => ({ id: crypto.randomUUID(), key: p.key, value: p.value, enabled: true }))
        }
      }
      // Quick-load: reuse whatever key/values are already sitting in the Form tab,
      // so switching encoders on the same fields is instant.
      if (seededRows.length === 0) {
        const sourceRows = (formRows[tabId] ?? []).filter((r) => r.key.trim())
        if (sourceRows.length > 0) {
          seededRows = sourceRows.map((r) => ({
            id: crypto.randomUUID(),
            key: r.key,
            value: formRowText(r),
            enabled: r.enabled,
          }))
        }
      }
      // Fall back to DTO fields if nothing else yielded rows
      if (seededRows.length === 0 && dtoFields?.length) {
        seededRows = dtoFields.map((f) => ({
          id: crypto.randomUUID(),
          key: f.name,
          value: f.default_value ?? '',
          enabled: true,
        }))
      }

      // The mismatch this mode exists to fix: an explicit Content-Type header stuck
      // on application/json sends a JSON body to an endpoint that only parses
      // form-urlencoded (e.g. an OAuth2 `/connect/token` call), producing a
      // different, earlier-stage error than the same request sent correctly encoded.
      // Correct it the moment the user picks this encoder rather than leaving it to
      // silently override the correct default at dispatch time.
      const correctedHeaders = draft?.headers.map((h) =>
        h.enabled && h.key.trim().toLowerCase() === 'content-type' && h.value.toLowerCase().includes('application/json')
          ? { ...h, value: 'application/x-www-form-urlencoded' }
          : h,
      )

      set((s) => ({
        bodyModes: { ...s.bodyModes, [tabId]: 'urlencoded' },
        urlencodedRows: { ...s.urlencodedRows, [tabId]: seededRows },
        requestDrafts:
          draft && correctedHeaders
            ? { ...s.requestDrafts, [tabId]: { ...draft, headers: correctedHeaders } }
            : s.requestDrafts,
      }))
      return
    }

    // mode === 'raw': serialize whichever mode was active into the draft body.
    const previousMode = bodyModes[tabId] ?? 'form'
    if (previousMode === 'urlencoded') {
      const serialized = serializeUrlencodedRowsToBody(urlencodedRows[tabId] ?? []) || (draft?.body ?? '')
      set((s) => ({
        bodyModes: { ...s.bodyModes, [tabId]: 'raw' },
        requestDrafts: draft
          ? { ...s.requestDrafts, [tabId]: { ...draft, body: serialized } }
          : s.requestDrafts,
      }))
      return
    }
    // From Form-data or Binary the draft body stays as it is: their rows are kept as rows, not as a body.
    if (previousMode === 'multipart' || previousMode === 'binary') {
      set((s) => ({ bodyModes: { ...s.bodyModes, [tabId]: 'raw' } }))
      return
    }
    // Switch to raw from form: serialize enabled form rows to JSON
    const serialized = serializeFormRowsToJson(formRows[tabId] ?? []) || (draft?.body ?? '')
    set((s) => ({
      bodyModes: { ...s.bodyModes, [tabId]: 'raw' },
      requestDrafts: draft
        ? { ...s.requestDrafts, [tabId]: { ...draft, body: serialized } }
        : s.requestDrafts,
    }))
  },

  addFormRow: (tabId) => {
    const newRow: FormBodyRow = { id: crypto.randomUUID(), key: '', value: '', enabled: true }
    set((s) => ({
      formRows: { ...s.formRows, [tabId]: [...(s.formRows[tabId] ?? []), newRow] },
    }))
  },

  addSampleFormRows: (tabId, rows) => {
    set((s) => ({
      formRows: { ...s.formRows, [tabId]: [...(s.formRows[tabId] ?? []), ...rows] },
    }))
  },

  updateFormRow: (tabId, rowId, patch) => {
    set((s) => ({
      formRows: {
        ...s.formRows,
        [tabId]: (s.formRows[tabId] ?? []).map((r) => {
          if (r.id !== rowId) return r
          const next = { ...r, ...patch }
          if (next.sample) delete next.sample
          return next
        }),
      },
    }))
  },

  removeFormRow: (tabId, rowId) => {
    set((s) => ({
      formRows: {
        ...s.formRows,
        [tabId]: (s.formRows[tabId] ?? []).filter((r) => r.id !== rowId),
      },
    }))
  },

  addUrlencodedRow: (tabId) => {
    const newRow: FormBodyRow = { id: crypto.randomUUID(), key: '', value: '', enabled: true }
    set((s) => ({
      urlencodedRows: { ...s.urlencodedRows, [tabId]: [...(s.urlencodedRows[tabId] ?? []), newRow] },
    }))
  },

  updateUrlencodedRow: (tabId, rowId, patch) => {
    set((s) => ({
      urlencodedRows: {
        ...s.urlencodedRows,
        [tabId]: (s.urlencodedRows[tabId] ?? []).map((r) => (r.id === rowId ? { ...r, ...patch } : r)),
      },
    }))
  },

  removeUrlencodedRow: (tabId, rowId) => {
    set((s) => ({
      urlencodedRows: {
        ...s.urlencodedRows,
        [tabId]: (s.urlencodedRows[tabId] ?? []).filter((r) => r.id !== rowId),
      },
    }))
  },

  addMultipartRow: (tabId, kind) => {
    const newRow: MultipartRow = { id: crypto.randomUUID(), key: '', value: '', enabled: true, kind }
    set((s) => ({
      multipartRows: { ...s.multipartRows, [tabId]: [...(s.multipartRows[tabId] ?? []), newRow] },
    }))
  },

  updateMultipartRow: (tabId, rowId, patch) => {
    set((s) => ({
      multipartRows: {
        ...s.multipartRows,
        [tabId]: (s.multipartRows[tabId] ?? []).map((r) => (r.id === rowId ? { ...r, ...patch } : r)),
      },
    }))
  },

  removeMultipartRow: (tabId, rowId) => {
    set((s) => ({
      multipartRows: {
        ...s.multipartRows,
        [tabId]: (s.multipartRows[tabId] ?? []).filter((r) => r.id !== rowId),
      },
    }))
  },

  loadUrlencodedRowsFromForm: (tabId) => {
    const sourceRows = get().formRows[tabId] ?? []
    set((s) => ({
      urlencodedRows: {
        ...s.urlencodedRows,
        [tabId]: sourceRows.map((r) => ({ id: crypto.randomUUID(), key: r.key, value: formRowText(r), enabled: r.enabled })),
      },
    }))
  },

  // ── Contract onboarding nudge ─────────────────────────────────────────────

  dismissedContractNudges: {},

  dismissContractNudge: (tabId) => {
    set((s) => ({ dismissedContractNudges: { ...s.dismissedContractNudges, [tabId]: true } }))
  },

  // ── Request panel sub-tab ─────────────────────────────────────────────────

  activeSubTab: {},

  setActiveSubTab: (tabId, subTab) => {
    set((s) => ({ activeSubTab: { ...s.activeSubTab, [tabId]: subTab } }))
  },

  // ── Unified save status ───────────────────────────────────────────────────

  saveStatus: _restoredDrafts.saveStatus,

  setSaveStatus: (tabId, status) => {
    // Any edit to the draft pins a preview tab.
    if (status === 'unsaved') get().pinTab(tabId)
    set((s) => ({ saveStatus: { ...s.saveStatus, [tabId]: status } }))
  },

  draftChanges: {},
  setDraftChanges: (tabId, changes) => {
    set((s) => ({ draftChanges: { ...s.draftChanges, [tabId]: changes } }))
  },

  // ── Resource field manager ────────────────────────────────────────────────

  fieldManagerResourceId: null,
  fieldManagerHighlightFieldName: null,

  openResourceFieldManager: (resourceId, highlightFieldName) =>
    set({ fieldManagerResourceId: resourceId, fieldManagerHighlightFieldName: highlightFieldName ?? null }),

  closeResourceFieldManager: () => set({ fieldManagerResourceId: null, fieldManagerHighlightFieldName: null }),

  // ── Variable State ──────────────────────────────────────────────────────────
  globalVariablesPanelOpen: false,

  toggleGlobalVariablesPanel: () => {
    set((s) => {
      const leaving = _leaveActiveFullScreen(s)
      return leaving !== s.responseFullScreen
        ? { globalVariablesPanelOpen: true, responseFullScreen: leaving }
        : { globalVariablesPanelOpen: !s.globalVariablesPanelOpen }
    })
  },
  showGlobalVariablesPanel: () => {
    set((s) => ({ globalVariablesPanelOpen: true, responseFullScreen: _leaveActiveFullScreen(s) }))
  },

  globalVariablesPanelTab: 'global',
  setGlobalVariablesPanelTab: (tab) => set({ globalVariablesPanelTab: tab }),

  pendingVariableKeyToFocus: null,
  pendingVariableEnvironmentIdToFocus: null,
  focusVariablesPanelOnKey: (key, projectId, environmentId) =>
    set((s) => ({
      responseFullScreen: _leaveActiveFullScreen(s),
      globalVariablesPanelOpen: true,
      globalVariablesPanelTab: 'project',
      pendingVariableKeyToFocus: key,
      pendingVariableEnvironmentIdToFocus: environmentId ?? null,
      selectedProjectId: projectId,
    })),
  clearPendingVariableKeyToFocus: () => set({ pendingVariableKeyToFocus: null, pendingVariableEnvironmentIdToFocus: null }),
  pendingGlobalVariableKeyToFocus: null,
  focusGlobalVariable: (key) =>
    set((s) => ({
      responseFullScreen: _leaveActiveFullScreen(s),
      globalVariablesPanelOpen: true,
      globalVariablesPanelTab: 'global',
      pendingGlobalVariableKeyToFocus: key,
    })),
  clearPendingGlobalVariableKeyToFocus: () => set({ pendingGlobalVariableKeyToFocus: null }),
  pendingOverrideToFocus: null,
  focusVariableOverride: (key, environmentId) =>
    set((s) => ({
      responseFullScreen: _leaveActiveFullScreen(s),
      globalVariablesPanelOpen: true,
      globalVariablesPanelTab: 'global',
      pendingOverrideToFocus: { key, environmentId },
    })),
  clearPendingOverrideToFocus: () => set({ pendingOverrideToFocus: null }),

  // ── Environment State ───────────────────────────────────────────────────────
  activeEnvironmentId: _storedActiveEnvironmentId,
  setActiveEnvironment: (id) => {
    if (id == null) {
      localStorage.removeItem(ACTIVE_ENV_KEY)
    } else {
      localStorage.setItem(ACTIVE_ENV_KEY, id)
    }
    set({ activeEnvironmentId: id })
  },
  productionRunConfirmed: false,
  confirmProductionRun: () => set({ productionRunConfirmed: true }),

  // ── Chain Rule State ──────────────────────────────────────────────────────────
  chainRules: _restoredDrafts.chainRules,

  addChainRule: (tabId) => {
    const rule: ChainRule = {
      id: crypto.randomUUID(),
      jsonPath: '',
      variableKey: '',
      scope: 'env' as ChainRuleScope,
    }
    set((s) => ({
      chainRules: {
        ...s.chainRules,
        [tabId]: [...(s.chainRules[tabId] ?? []), rule],
      },
    }))
  },

  addChainRuleFromTemplate: (tabId, template) => {
    const rule: ChainRule = { id: crypto.randomUUID(), ...template }
    set((s) => ({
      chainRules: {
        ...s.chainRules,
        [tabId]: [...(s.chainRules[tabId] ?? []), rule],
      },
    }))
  },

  updateChainRule: (tabId, id, patch) => {
    set((s) => ({
      chainRules: {
        ...s.chainRules,
        [tabId]: (s.chainRules[tabId] ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r)),
      },
    }))
  },

  removeChainRule: (tabId, id) => {
    set((s) => ({
      chainRules: {
        ...s.chainRules,
        [tabId]: (s.chainRules[tabId] ?? []).filter((r) => r.id !== id),
      },
    }))
  },

  // ── Scenario (Workflow) tab drafts ────────────────────────────────────────────
  scenarioDrafts: {},

  seedScenarioDraft: (tabId, initialForm, template) => {
    const { scenarioDrafts } = get()
    if (scenarioDrafts[tabId]) return // idempotent — preserve existing edits
    set({
      scenarioDrafts: {
        ...scenarioDrafts,
        [tabId]: {
          form: initialForm,
          dryRunResults: {},
          fieldTouched: {},
          // A saved workflow opens with its steps closed (one summary row each); a step added later opens.
          collapsedKeys: initialForm.steps.map((step) => step.key),
          noExampleHint: {},
          ...(template ? { template } : {}),
        },
      },
    })
  },

  updateScenarioDraft: (tabId, updater) => {
    const { scenarioDrafts } = get()
    const existing = scenarioDrafts[tabId]
    if (!existing) return
    set({ scenarioDrafts: { ...scenarioDrafts, [tabId]: updater(existing) } })
  },

  discardScenarioDraft: (tabId) => {
    const { scenarioDrafts, saveStatus } = get()
    if (!(tabId in scenarioDrafts)) return
    const next = { ...scenarioDrafts }
    delete next[tabId]
    // The draft's unsaved flag goes with it, or a closed-and-discarded workflow would keep
    // warning on reload and logout.
    const nextStatus = { ...saveStatus }
    delete nextStatus[tabId]
    set({ scenarioDrafts: next, saveStatus: nextStatus })
  },

  activeScenarioTabViewMode: readPersistedWorkflowViews(_activeUserId),
  setScenarioTabViewMode: (tabId, mode) => {
    set((s) => ({ activeScenarioTabViewMode: { ...s.activeScenarioTabViewMode, [tabId]: mode } }))
  },

  scenarioLinkedRunId: {},
  setScenarioLinkedRun: (suiteId, runId) => {
    set((s) => {
      if (runId === null) {
        const next = { ...s.scenarioLinkedRunId }
        delete next[suiteId]
        return { scenarioLinkedRunId: next }
      }
      return { scenarioLinkedRunId: { ...s.scenarioLinkedRunId, [suiteId]: runId } }
    })
  },

  pendingScenarioSeed: {},
  setPendingScenarioSeed: (tabId, seed) => {
    set((s) => ({ pendingScenarioSeed: { ...s.pendingScenarioSeed, [tabId]: seed } }))
  },
  clearPendingScenarioSeed: (tabId) => {
    set((s) => {
      if (!(tabId in s.pendingScenarioSeed)) return s
      const next = { ...s.pendingScenarioSeed }
      delete next[tabId]
      return { pendingScenarioSeed: next }
    })
  },
}))

// Saves unsaved drafts of open tabs and the selected project per user, so a reload or a
// return visit picks up where the person left off (UX-restore-tabs-after-reload). Only writes
// when a watched slice changes; `persistDrafts` strips credentials before saving.
useUIStore.subscribe((state, prev) => {
  if (!_activeUserId) return
  if (state.selectedProjectId && state.selectedProjectId !== prev.selectedProjectId) {
    persistLastProject(_activeUserId, state.selectedProjectId)
  }
  if (
    state.openTabs !== prev.openTabs ||
    state.requestDrafts !== prev.requestDrafts ||
    state.queryParamDrafts !== prev.queryParamDrafts ||
    state.pathParamDrafts !== prev.pathParamDrafts ||
    state.bodyModes !== prev.bodyModes ||
    state.formRows !== prev.formRows ||
    state.urlencodedRows !== prev.urlencodedRows ||
    state.multipartRows !== prev.multipartRows ||
    state.chainRules !== prev.chainRules ||
    state.saveStatus !== prev.saveStatus
  ) {
    persistDrafts(_activeUserId, state.openTabs, state, _seedServerValues, _pendingRedactionMarks)
  }
})

// Keeps the split valid whenever the open tabs, the active tab or the split change (a tab closed, a tab
// opened in the focused pane, the focus moved), and remembers it per browser like the open tabs.
useUIStore.subscribe((state, prev) => {
  if (state.openTabs === prev.openTabs && state.activeTabId === prev.activeTabId && state.split === prev.split) return
  const prevOpenIds = state.openTabs === prev.openTabs ? null : new Set(prev.openTabs.map((t) => t.id))
  const next = normalizeSplit(state.split, state.openTabs, state.activeTabId, prevOpenIds)
  if (next !== state.split) {
    useUIStore.setState({ split: next })
    return
  }
  if (state.split !== prev.split) persistSplit(_activeUserId, state.split)
})

// Remembers which Workflow tabs were left on Run, per user like the open tabs (UX-restore-workflow-view).
useUIStore.subscribe((state, prev) => {
  if (state.activeScenarioTabViewMode !== prev.activeScenarioTabViewMode) {
    persistWorkflowViews(_activeUserId, state.activeScenarioTabViewMode)
  }
})

/** How many open tabs hold an unsaved secret the person typed, which a reload or a logout will leave
 *  blank (`persistDrafts` never saves a secret). Read when the page is about to go, not subscribed to. */
export function countUnsavedSecretDraftTabs(): number {
  const state = useUIStore.getState()
  return countTabsWithTypedSecrets(state.openTabs, state, _seedServerValues)
}

/** Whether this tab's draft was seeded from its saved values since the app loaded or the person signed in. */
export function hasSeededDraft(tabId: string): boolean {
  return tabId in _seedServerValues
}

// ── Derived selectors ─────────────────────────────────────────────────────────

/** Returns the active WorkspaceTab, or null when no tab is active. */
export function useActiveTab(): WorkspaceTab | null {
  return useUIStore((s) => s.openTabs.find((t) => t.id === s.activeTabId) ?? null)
}

// ── Session helpers (2026-08-20 UX audit P1-1) ────────────────────────────────
// Called from useAuthMutations.ts, not resetUIStore() — logging in/out must not
// touch device preferences (theme, panel widths), only the per-user working set.

/** Call on successful login/register so this user's own tabs (if any were left
 *  from a previous session on this machine) load instead of staying on whatever
 *  the previously-authenticated user (or nobody) had open. */
export function loadUIStoreForUser(userId: string): void {
  _activeUserId = userId
  const { openTabs, activeTabId } = _readPersistedTabs(userId)
  const { redactionMarks, ...drafts } = readPersistedDrafts(userId, new Set(openTabs.map((t) => t.id)))
  _pendingRedactionMarks = redactionMarks
  _seedServerValues = {}
  useUIStore.setState({
    openTabs,
    activeTabId,
    split: readPersistedSplit(userId, openTabs, activeTabId),
    activeScenarioTabViewMode: readPersistedWorkflowViews(userId),
    tabViewModes: {},
    selectedProjectId: _restoreSelectedProject(userId, openTabs, activeTabId),
    ...drafts,
    authDrafts: {},
    recentEndpoints: _readPersistedRecents(userId),
    recentSends: _readPersistedSends(userId),
    pendingSendLoad: null,
    favoriteEndpoints: _readPersistedFavorites(userId),
    recentSearchQueries: _readPersistedRecentSearches(userId),
    contractHealthLastViewedAt: _readPersistedContractHealthLastViewed(userId),
    productionRunConfirmed: false,
    responseFullScreen: {},
  })
  // Workflow runs and workflow-local values (WF-06) hold the previous user's responses and tokens.
  resetScenarioRunStore()
  // The login switcher's failures name the previous person's attempts (ADR 039 §6).
  resetLoginSwitchStore()
}

/** Call on logout. Clears this browser's in-memory working set (so the next
 *  person on a shared machine doesn't see it) and the account-scoped data that
 *  has no per-user namespace (active environment, any not-yet-imported legacy
 *  global variables) — but
 *  leaves the just-logged-out user's own `postboy:open-tabs:<id>` entry alone,
 *  so it's there again next time they log in, and never touches device prefs. */
export function clearSessionOnLogout(): void {
  localStorage.removeItem(ACTIVE_ENV_KEY)
  writeNoEnvironmentProjects([])
  localStorage.removeItem(GLOBAL_VARS_KEY)
  _activeUserId = null
  _unverifiedLastProjectId = null
  _pendingRedactionMarks = {}
  _seedServerValues = {}
  useUIStore.setState({
    openTabs: [],
    activeTabId: null,
    split: null,
    tabViewModes: {},
    recentlyClosed: [],
    selectedProjectId: null,
    activeEnvironmentId: null,
    recentEndpoints: [],
    recentSends: [],
    pendingSendLoad: null,
    favoriteEndpoints: [],
    recentSearchQueries: [],
    contractHealthLastViewedAt: {},
    pendingBaseUrlFocusProjectId: null,
    productionRunConfirmed: false,
    // This person's unsaved drafts stay in their own saved namespace, not in memory for the next one.
    requestDrafts: {},
    queryParamDrafts: {},
    pathParamDrafts: {},
    authDrafts: {},
    bodyModes: {},
    formRows: {},
    urlencodedRows: {},
    multipartRows: {},
    chainRules: {},
    saveStatus: {},
    // History tab ids do not depend on the user: the next person's tab must open as recorded.
    historySendModes: {},
    historyAuthModes: {},
    responseFullScreen: {},
    // A linked run is UI state for this session only; on logout the next person must not
    // open this person's linked run expanded. (activeScenarioTabViewMode is intentionally
    // left set — it matches existing practice and defaults to 'edit' per tab id.)
    scenarioLinkedRunId: {},
  })
  resetScenarioRunStore()
  // The login switcher's failures name the previous person's attempts (ADR 039 §6).
  resetLoginSwitchStore()
}

// ── Test helpers ──────────────────────────────────────────────────────────────

/** Reset all mutable per-session UI state. Call in beforeEach to prevent cross-test pollution. */
export function resetUIStore() {
  const _keys = _tabsStorageKeys(_activeUserId)
  localStorage.removeItem(ACTIVE_ENV_KEY)
  writeNoEnvironmentProjects([])
  localStorage.removeItem('theme')
  localStorage.removeItem(ANIME_EFFECTS_KEY)
  localStorage.removeItem(ANIME_SOUND_KEY)
  localStorage.removeItem(ANIME_VOLUME_KEY)
  localStorage.removeItem(ANIME_TUNE_KEY)
  localStorage.removeItem(PREVIEW_TABS_KEY)
  localStorage.removeItem('variablesPanelWidth')
  localStorage.removeItem('sidebarWidth')
  localStorage.removeItem('responseSideMenuWidth')
  localStorage.removeItem('postboy:request-response-split')
  localStorage.removeItem(FIELD_COLUMN_WIDTHS_KEY)
  localStorage.removeItem(_keys.tabs)
  localStorage.removeItem(_keys.activeTab)
  clearPersistedSplit(_activeUserId)
  localStorage.removeItem(GLOBAL_VARS_KEY)
  localStorage.removeItem(_recentsStorageKey(_activeUserId))
  localStorage.removeItem(_favoritesStorageKey(_activeUserId))
  localStorage.removeItem(_recentSearchesStorageKey(_activeUserId))
  localStorage.removeItem(_contractHealthLastViewedStorageKey(_activeUserId))
  clearPersistedDrafts(_activeUserId)
  clearLastProject(_activeUserId)
  _activeUserId = null
  _unverifiedLastProjectId = null
  _pendingRedactionMarks = {}
  _seedServerValues = {}
  document.documentElement.classList.add('dark')
  useUIStore.setState({
    openTabs: [],
    activeTabId: null,
    split: null,
    tabViewModes: {},
    recentlyClosed: [],
    selectedProjectId: null,
    requestDrafts: {},
    disabledProjectHeaders: {},
    baseUrlDisabled: {},
    historySendModes: {},
    historyAuthModes: {},
    responseFullScreen: {},
    responseSideMenuOpen: true,
    responseSideMenuWidth: RESPONSE_SIDE_MENU_DEFAULT_WIDTH,
    globalVariablesPanelOpen: false,
    globalVariablesPanelTab: 'global',
    pendingVariableKeyToFocus: null,
    pendingVariableEnvironmentIdToFocus: null,
    pendingGlobalVariableKeyToFocus: null,
    pendingOverrideToFocus: null,
    sidebarSearchTrigger: 0,
    sidebarFilterQueries: {},
    sidebarReadinessFilters: {},
    commandPaletteTrigger: 0,
    sendActiveRequestTrigger: 0,
    sendActiveRequestTabId: null,
    handledSendActiveRequestTrigger: 0,
    urlBarFocusTrigger: 0,
    pendingUrlBarFocusTabId: null,
    validationTabRequest: null,
    extractRequest: null,
    activeScenarioSuiteId: null,
    scenarioPanelTrigger: 0,
    runActiveScenarioSuiteTrigger: 0,
    runScenarioSuiteTargetId: null,
    handledRunActiveScenarioSuiteTrigger: 0,
    openScenarioSuiteTrigger: 0,
    curlImportDialogOpen: false,
    isCreatingProject: false,
    shortcutsDialogTrigger: 0,
    postmanWordsDialogTrigger: 0,
    importEntrypointTrigger: 0,
    newEndpointTrigger: 0,
    pendingNewFolderProjectId: null,
    activeEnvironmentId: null,
    productionRunConfirmed: false,
    chainRules: {},
    bodyModes: {},
    formRows: {},
    urlencodedRows: {},
    multipartRows: {},
    scenarioDrafts: {},
    activeScenarioTabViewMode: {},
    scenarioLinkedRunId: {},
    pendingScenarioSeed: {},
    activeProjectSettingsSubTab: {},
    pendingBaseUrlFocusProjectId: null,
    dismissedContractNudges: {},
    activeSubTab: {},
    saveStatus: {},
    draftChanges: {},
    queryParamDrafts: {},
    pathParamDrafts: {},
    authDrafts: {},
    draftSeedVersion: {},
    fieldManagerResourceId: null,
    fieldManagerHighlightFieldName: null,
    theme: 'dark',
    animeLevel: 'off',
    animeSound: false,
    animeVolume: DEFAULT_ANIME_VOLUME,
    animeTune: parseAnimeTune(null),
    greenStreaks: {},
    previewTabs: readPreviewTabs(),
    sessionOverrides: {},
    variablesPanelWidth: 340,
    sidebarWidth: 256,
    requestResponseSplit: null,
    compareEnvironments: {},
    fieldColumnWidths: { request: {}, response: {} },
    recentEndpoints: [],
    recentSends: [],
    pendingSendLoad: null,
    favoriteEndpoints: [],
    recentSearchQueries: [],
    contractHealthLastViewedAt: {},
  })
}
