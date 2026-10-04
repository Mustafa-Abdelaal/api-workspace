import type { SourceEnvironments } from '@/types/sourceEnvironments'

/** A tagged environment: one that has a stored Source Sync contract (ADR 031 §3). */
export interface TaggedEnvironment {
  id: string
  name: string
}

/** Where one imported endpoint exists across tagged environments, from the active one's point of view. */
export interface EndpointPresence {
  /** Tagged environments whose contract has the endpoint, most recently synced first. Empty = untagged. */
  presentIn: TaggedEnvironment[]
  /** Tagged environments whose contract lacks it. */
  missingFrom: TaggedEnvironment[]
  /** The active environment when it is tagged (has a contract), else `null` (ADR 031 §7). */
  activeTagged: TaggedEnvironment | null
  /** Greyed in the sidebar: tagged elsewhere, but not in the active tagged environment. */
  greyed: boolean
  /** Sidebar chips: the environments it is in, shown only when it is missing from some — under an
   *  active tagged environment, only when it is missing from that one. */
  chips: TaggedEnvironment[]
  /** The environment the "differs" comparison is relative to: the active tagged one when it has
   *  the endpoint, else the most recently synced one that does. */
  reference: TaggedEnvironment | null
  /** Tagged environments that have the endpoint with a different comparison hash than `reference`. */
  differsOn: TaggedEnvironment[]
}

export const UNTAGGED: EndpointPresence = {
  presentIn: [],
  missingFrom: [],
  activeTagged: null,
  greyed: false,
  chips: [],
  reference: null,
  differsOn: [],
}

type KeyIndex = Map<string, Map<string, string>>

/** Per response: endpoint key → (contract id → comparison hash). Built once per fetched object and
 *  shared by every sidebar row, instead of each row scanning the whole list. */
const keyIndexes = new WeakMap<SourceEnvironments, KeyIndex>()

function keyIndex(data: SourceEnvironments): KeyIndex {
  let index = keyIndexes.get(data)
  if (!index) {
    index = new Map(data.endpoints.map((e) => [e.key, new Map(e.contracts.map((c) => [c.id, c.compare_hash]))]))
    keyIndexes.set(data, index)
  }
  return index
}

/** Derives an endpoint's presence from the project's stored contracts (ADR 031 §3, §7). The Manual
 *  push is not an environment, so it never tags, greys or differs. `sourceKey` is the endpoint's
 *  `source.key`; `null` (a hand-made endpoint) is always untagged. */
export function endpointPresence(
  data: SourceEnvironments | undefined,
  sourceKey: string | null,
  activeEnvironmentId: string | null,
): EndpointPresence {
  if (!data || sourceKey === null) return UNTAGGED

  // Contracts arrive most recently synced first; keep that order throughout.
  const tagged = data.contracts.flatMap((c) => (c.environment ? [{ contractId: c.id, env: c.environment }] : []))
  if (tagged.length === 0) return UNTAGGED

  const hashes = keyIndex(data).get(sourceKey) ?? new Map<string, string>()
  const present = tagged.filter((t) => hashes.has(t.contractId))
  if (present.length === 0) return UNTAGGED

  const presentIn = present.map((t) => t.env)
  const missingFrom = tagged.filter((t) => !hashes.has(t.contractId)).map((t) => t.env)
  const activeTagged = tagged.find((t) => t.env.id === activeEnvironmentId)?.env ?? null
  const greyed = activeTagged !== null && !presentIn.some((e) => e.id === activeTagged.id)
  const chips = (activeTagged ? greyed : missingFrom.length > 0) ? presentIn : []

  const referenceEntry = present.find((t) => t.env.id === activeTagged?.id) ?? present[0]
  const referenceHash = hashes.get(referenceEntry.contractId)
  const differsOn = present.filter((t) => hashes.get(t.contractId) !== referenceHash).map((t) => t.env)

  return { presentIn, missingFrom, activeTagged, greyed, chips, reference: referenceEntry.env, differsOn }
}

/** "development, staging and production" — environment names as prose. */
export function joinEnvironmentNames(envs: TaggedEnvironment[]): string {
  const names = envs.map((e) => e.name)
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** The sidebar chip's text: "only on development", or "on development and staging". */
export function presenceChipLabel(chips: TaggedEnvironment[]): string {
  return chips.length === 1 ? `only on ${chips[0].name}` : `on ${joinEnvironmentNames(chips)}`
}
