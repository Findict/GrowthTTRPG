import { ref, watch } from 'vue'
import { DEFAULT_LEVELS, MAX_LEVELS, MIN_LEVELS } from '@/data/rules'
import { copyCharacter, isSavedCharacter, newId, withIds } from '@/logic/character/character'
import { findHomebrew, replacedKinds, type HomebrewKind, type UsedHomebrew } from '@/logic/homebrew/homebrew'
import { rulesetFor, STANDARD_RULESET, type Ruleset } from '@/logic/rulesets/rulesets'
import { checkedTraitRules, DEFAULT_TRAIT_RULES, type TraitRules } from '@/logic/rulesets/traitRules'
import {
  toCampaignDowntime,
  type CampaignDowntime,
  type DowntimePlan,
  type ExplorePlace,
  type RunningDowntime,
} from '@/logic/downtime/downtime'
import { toEncounterEnemy, type Encounter, type EncounterEnemy } from '@/logic/encounters/encounters'
import { toFight, type Fight } from '@/logic/encounters/fight'
import { loadList, readFields, save, type ReadEach } from '@/logic/shared/saved'
import type { Character } from '@/types'

// GM mode: the GM's campaigns, saved in the GM's browser.
// Each campaign keeps a copy of every character brought to its lobby: the last version the GM saw. Players keep
// their own characters; the GM's copy is there to help them recover one.

export interface CampaignCharacter {
  character: Character
  /** The name the player joined with. */
  player: string
  /** When the GM got this version. */
  savedAt: string
}

export interface CampaignSettings {
  /** Players may bring their own characters, and make new ones. Off: they play the ready-to-go characters the GM sends. */
  ownCharacters: boolean
  /** The homebrew dataset the campaign uses: one of the GM's (logic/homebrew/homebrew). */
  homebrew: string | null
  /**
   * The kinds of data the dataset's entries are used for instead of the game's own ("vanilla") ones: "Keep vanilla data"
   * is off for these. For the others both are there. Another dataset starts with all vanilla data kept.
   */
  replaces: HomebrewKind[]
  /** The levels new characters start with. */
  startingLevels: number
  /** How players get their traits: the draft mode, and its numbers. */
  traits: TraitRules
}

export const DEFAULT_SETTINGS: CampaignSettings = {
  ownCharacters: true,
  homebrew: null,
  replaces: [],
  startingLevels: DEFAULT_LEVELS,
  traits: DEFAULT_TRAIT_RULES,
}

/** Older saves had "traitDraw" and "traitPick" instead of trait rules: draw n random traits, pick m. */
type OldSettings = { traitDraw?: unknown; traitPick?: unknown }

/** Settings from an older save or another browser, made sensible. */
export function checkedSettings(settings: (Partial<CampaignSettings> & OldSettings) | undefined): CampaignSettings {
  const all = { ...DEFAULT_SETTINGS, ...settings }
  const n = Math.round(Number(all.startingLevels))
  return {
    ownCharacters: all.ownCharacters !== false,
    homebrew: typeof all.homebrew === 'string' && all.homebrew ? all.homebrew : null,
    replaces: replacedKinds(settings),
    startingLevels: Number.isFinite(n) ? Math.min(MAX_LEVELS, Math.max(MIN_LEVELS, n)) : DEFAULT_LEVELS,
    traits: checkedTraitRules(settings?.traits, settings ?? {}),
  }
}

/** How a character is made: the ruleset (its starting levels and how traits are handed out), and who makes it. */
export interface CreationRules {
  ruleset: Ruleset
  /**
   * Who makes the character. free: anyone, outside a campaign, with a ruleset they have: draw again as often as you
   * like. gm: the GM, making a ready-to-go one: draw again as often as they like. player: a player in a campaign's
   * lobby: a new draw only when the GM allows a reroll.
   */
  maker: 'free' | 'gm' | 'player'
  /** The homebrew dataset's id: the data it's made with. */
  homebrew: string | null
  /** Made in a campaign's lobby: it's in play in that campaign. */
  campaign: { id: string; name: string } | null
}

/** Outside a campaign: the Standard ruleset. */
export const FREE_CREATION: CreationRules = { ruleset: STANDARD_RULESET, maker: 'free', homebrew: null, campaign: null }

/** The campaign's homebrew, as its settings use it. Null: the game's own data. */
export function campaignHomebrew(campaign: Campaign): UsedHomebrew | null {
  const dataset = findHomebrew(campaign.settings.homebrew)
  return dataset ? { ...dataset, replaces: campaign.settings.replaces } : null
}

/** A campaign's ruleset: its settings for new characters, and what its homebrew gives at character creation. */
export function campaignRuleset(campaign: Campaign): Ruleset {
  return rulesetFor(campaign.name, campaign.settings, campaignHomebrew(campaign))
}

export type LoreKind = 'location' | 'person' | 'group' | 'creature' | 'history' | 'other'

export const LORE_KINDS: { kind: LoreKind; label: string; plural: string }[] = [
  { kind: 'location', label: 'Location', plural: 'Locations' },
  { kind: 'person', label: 'Person', plural: 'People' },
  { kind: 'group', label: 'Group', plural: 'Groups and factions' },
  { kind: 'creature', label: 'Creature', plural: 'Creatures' },
  { kind: 'history', label: 'History', plural: 'History' },
  { kind: 'other', label: 'Other', plural: 'Other' },
]

/** A page of the campaign's encyclopedia: a location, a person, a bit of history. */
export interface LoreEntry {
  id: string
  kind: LoreKind
  name: string
  /** What players read, once it's shown to them. */
  text: string
  /** For the GM only: never sent to players. */
  secret: string
  /** Shown to players, in their encyclopedia. */
  shared: boolean
  updatedAt: string
}

/** What players get of a lore entry: no secrets. */
export type SharedLore = Pick<LoreEntry, 'id' | 'kind' | 'name' | 'text'>

export interface Campaign {
  id: string
  name: string
  description: string
  settings: CampaignSettings
  /** The lobby code it's hosted under, kept so players can reconnect with the same code. */
  lobbyCode?: string
  /** Copies of the characters players brought. */
  characters: CampaignCharacter[]
  /** Ready-to-go characters the GM made, to give to players. */
  ready: Character[]
  lore: LoreEntry[]
  /** Encounters (draft). Their enemies are made from the campaign's creatures: data, like its weapons. */
  encounters: Encounter[]
  /** The fight going on, or null. */
  fight: Fight | null
  /** Downtime: places to explore, things to study, planned downtimes, and the one going on. */
  downtime: CampaignDowntime
  /** The last time the GM ended a day, and the characters in the campaign then: each of them rests for it once. */
  lastDay?: { id: string; at: string; characters: string[] }
  createdAt: string
  updatedAt: string
}

const STORAGE_KEY = 'growth.campaigns'

/** Every one of them has to be readable: for a campaign that isn't from this browser's saves. */
const readAll: ReadEach = (values, what, read) =>
  (Array.isArray(values) ? values : []).map((value: unknown) => {
    const one = read(value)
    if (one === null) throw new Error(`${what} can't be read`)
    return one
  })

const readCharacter = (value: unknown) => (isSavedCharacter(value) ? withIds(value) : null)

/** Campaigns saved by an older version miss the newer parts, and have names where there are ids now. */
function complete(campaign: Partial<Campaign>, each: ReadEach = readAll): Campaign {
  return {
    ...(campaign as Campaign),
    settings: checkedSettings(campaign.settings),
    characters: each(campaign.characters, `Copy of a character in ${campaign.name}`, (value) => {
      const copy = readFields<CampaignCharacter>(value)
      const character = readCharacter(copy?.character)
      return copy && character && { ...copy, character }
    }),
    ready: each(campaign.ready, `Ready-to-go character in ${campaign.name}`, readCharacter),
    lore: each(campaign.lore, `Lore in ${campaign.name}`, readFields<LoreEntry>),
    encounters: each(campaign.encounters, `Encounter in ${campaign.name}`, (value) => {
      const encounter = readFields<Encounter>(value)
      return (
        encounter && {
          ...encounter,
          enemies: ((encounter.enemies ?? []) as unknown[])
            .map(toEncounterEnemy)
            .filter((enemy): enemy is EncounterEnemy => enemy !== null),
        }
      )
    }),
    fight: toFight(campaign.fight),
    downtime: toCampaignDowntime(campaign.downtime),
  }
}

const load = () =>
  loadList(STORAGE_KEY, 'your campaigns', 'Campaign', (value, each) => {
    const campaign = readFields<Partial<Campaign>>(value)
    return campaign && typeof campaign.id === 'string' ? complete(campaign, each) : null
  })

const campaigns = ref<Campaign[]>(load())

watch(campaigns, (list) => save(STORAGE_KEY, list), { deep: true })

// The app open in another tab: keep up with its changes, so neither overwrites the other.
window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY) campaigns.value = load()
})

/** Replaces the item with the same id, or adds it. */
function upsert<T extends { id: string }>(list: T[], item: T) {
  const index = list.findIndex((existing) => existing.id === item.id)
  if (index === -1) list.push(item)
  else list[index] = item
}

/** A plain copy, so later edits to the original don't reach the saved one. */
function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function useCampaigns() {
  function find(id: string): Campaign | undefined {
    return campaigns.value.find((campaign) => campaign.id === id)
  }

  /** Changes a campaign, if it still exists, and marks it changed. */
  function change(id: string, apply: (campaign: Campaign) => void) {
    const campaign = find(id)
    if (!campaign) return
    apply(campaign)
    campaign.updatedAt = new Date().toISOString()
  }

  function create(name: string, description: string): Campaign {
    const now = new Date().toISOString()
    campaigns.value.push(
      complete({ id: newId(), name, description, createdAt: now, updatedAt: now }),
    )
    return campaigns.value[campaigns.value.length - 1]
  }

  function update(id: string, changes: Partial<Pick<Campaign, 'name' | 'description' | 'lobbyCode'>>) {
    change(id, (campaign) => Object.assign(campaign, changes))
  }

  function setSettings(id: string, settings: Partial<CampaignSettings>) {
    change(id, (campaign) => {
      // Another dataset: all of the game's data next to it, unless told otherwise.
      const other = 'homebrew' in settings && settings.homebrew !== campaign.settings.homebrew
      const replaces = other ? [] : campaign.settings.replaces
      Object.assign(campaign.settings, checkedSettings({ ...campaign.settings, replaces, ...settings }))
    })
  }

  function remove(id: string) {
    campaigns.value = campaigns.value.filter((campaign) => campaign.id !== id)
  }

  /** A campaign from a file (logic/campaign/exports): in place of the one with the same id, or added. */
  function put(campaign: Partial<Campaign>): Campaign {
    const now = new Date().toISOString()
    const whole = complete({
      ...campaign,
      id: typeof campaign.id === 'string' && campaign.id ? campaign.id : newId(),
      name: String(campaign.name ?? '').trim() || 'Campaign',
      description: String(campaign.description ?? ''),
      createdAt: typeof campaign.createdAt === 'string' ? campaign.createdAt : now,
      updatedAt: now,
    })
    upsert(campaigns.value, whole)
    return find(whole.id) ?? whole
  }

  // ---------- Players' characters ----------

  /** Saves the GM's copy of a character: the version just received from its player. */
  function keepCopy(campaignId: string, character: Character, player: string) {
    change(campaignId, (campaign) => {
      const copy: CampaignCharacter = { character: copyCharacter(character), player, savedAt: new Date().toISOString() }
      const index = campaign.characters.findIndex((c) => c.character.id === character.id)
      if (index === -1) campaign.characters.push(copy)
      else campaign.characters[index] = copy
    })
  }

  function removeCopy(campaignId: string, characterId: string) {
    change(campaignId, (campaign) => {
      campaign.characters = campaign.characters.filter((c) => c.character.id !== characterId)
    })
  }

  // ---------- Ready-to-go characters ----------

  function saveReady(campaignId: string, character: Character) {
    change(campaignId, (campaign) =>
      upsert(campaign.ready, { ...copyCharacter(character), updatedAt: new Date().toISOString() }),
    )
  }

  function removeReady(campaignId: string, characterId: string) {
    change(campaignId, (campaign) => {
      campaign.ready = campaign.ready.filter((c) => c.id !== characterId)
    })
  }

  // ---------- Lore ----------

  function saveLore(campaignId: string, entry: LoreEntry) {
    change(campaignId, (campaign) => upsert(campaign.lore, { ...plain(entry), updatedAt: new Date().toISOString() }))
  }

  function removeLore(campaignId: string, entryId: string) {
    change(campaignId, (campaign) => {
      campaign.lore = campaign.lore.filter((entry) => entry.id !== entryId)
      for (const encounter of campaign.encounters) if (encounter.locationId === entryId) encounter.locationId = null
      for (const place of campaign.downtime.places) if (place.locationId === entryId) place.locationId = null
    })
  }

  // ---------- Encounters (draft) ----------

  function saveEncounter(campaignId: string, encounter: Encounter) {
    change(campaignId, (campaign) => upsert(campaign.encounters, plain(encounter)))
  }

  /** Moves an encounter up (-1) or down (1) the list: the GM's own order. */
  function moveEncounter(campaignId: string, encounterId: string, by: -1 | 1) {
    change(campaignId, ({ encounters }) => {
      const from = encounters.findIndex((encounter) => encounter.id === encounterId)
      const to = from + by
      if (from < 0 || to < 0 || to >= encounters.length) return
      encounters.splice(to, 0, ...encounters.splice(from, 1))
    })
  }

  function removeEncounter(campaignId: string, encounterId: string) {
    change(campaignId, (campaign) => {
      campaign.encounters = campaign.encounters.filter((encounter) => encounter.id !== encounterId)
    })
  }

  /** Starts a fight, or ends the one going on (null). */
  function setFight(campaignId: string, fight: Fight | null) {
    change(campaignId, (campaign) => {
      campaign.fight = fight ? plain(fight) : null
    })
  }

  /** Changes the fight going on: a new turn, or what an enemy does. */
  function changeFight(campaignId: string, apply: (fight: Fight) => void) {
    change(campaignId, (campaign) => {
      if (campaign.fight) apply(campaign.fight)
    })
  }

  // ---------- Downtime ----------

  function savePlace(campaignId: string, place: ExplorePlace) {
    change(campaignId, (campaign) => upsert(campaign.downtime.places, plain(place)))
  }

  /** Also takes it out of planned downtimes. */
  function removePlace(campaignId: string, placeId: string) {
    change(campaignId, (campaign) => {
      campaign.downtime.places = campaign.downtime.places.filter((place) => place.id !== placeId)
      for (const plan of campaign.downtime.plans) plan.places = plan.places.filter((id) => id !== placeId)
    })
  }

  /** Forgets who studied an item or weapon in this campaign, so they can study it again. */
  function forgetStudied(campaignId: string, key: string) {
    change(campaignId, (campaign) => {
      const { [key]: _forgotten, ...rest } = campaign.downtime.studied
      campaign.downtime.studied = rest
    })
  }

  function savePlan(campaignId: string, plan: DowntimePlan) {
    change(campaignId, (campaign) => upsert(campaign.downtime.plans, plain(plan)))
  }

  function removePlan(campaignId: string, planId: string) {
    change(campaignId, (campaign) => {
      campaign.downtime.plans = campaign.downtime.plans.filter((plan) => plan.id !== planId)
    })
  }

  /** A day ends, for every character in the campaign now. */
  function endDay(campaignId: string, id: string) {
    change(campaignId, (campaign) => {
      const characters = campaign.characters.map(({ character }) => character.id)
      campaign.lastDay = { id, at: new Date().toISOString(), characters }
    })
  }

  /** Changes the downtime going on, and the places and things in it: exploring and studying change them too. */
  function changeDowntime(campaignId: string, apply: (downtime: CampaignDowntime) => void) {
    change(campaignId, (campaign) => apply(campaign.downtime))
  }

  /** Starts a downtime, or ends the one going on (null). */
  function setRunning(campaignId: string, running: RunningDowntime | null) {
    change(campaignId, (campaign) => {
      campaign.downtime.running = running ? plain(running) : null
    })
  }

  return {
    campaigns,
    find,
    create,
    update,
    setSettings,
    remove,
    put,
    keepCopy,
    removeCopy,
    saveReady,
    removeReady,
    saveLore,
    removeLore,
    saveEncounter,
    moveEncounter,
    removeEncounter,
    setFight,
    changeFight,
    savePlace,
    removePlace,
    forgetStudied,
    savePlan,
    removePlan,
    changeDowntime,
    endDay,
    setRunning,
  }
}

/** What players in the lobby get of a campaign. Secrets and unshared lore stay with the GM. */
export function sharedLore(campaign: Campaign): SharedLore[] {
  return campaign.lore
    .filter((entry) => entry.shared)
    .map(({ id, kind, name, text }) => ({ id, kind, name, text }))
}
