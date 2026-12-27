<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, ref, watch, watchEffect } from 'vue'
import { version } from '../package.json'
import CampaignList from './components/campaign/CampaignList.vue'
import CampaignView, { type CampaignTab } from './components/campaign/CampaignView.vue'
import CharacterCreator from './components/character/creator/CharacterCreator.vue'
import CharacterSheet from './components/character/CharacterSheet.vue'
import GmHome from './components/home/GmHome.vue'
import DowntimeView from './components/downtime/DowntimeView.vue'
// A player's downtime: puts a tutor's roll and healing from others on the character, also off the downtime screen.
import './logic/downtime/downtimePlayer'
import GmLobby from './components/lobby/GmLobby.vue'
import HomebrewEditor from './components/homebrew/HomebrewEditor.vue'
import HomebrewList from './components/homebrew/HomebrewList.vue'
import HostLobby from './components/lobby/HostLobby.vue'
import JoinLobby from './components/lobby/JoinLobby.vue'
import PlayerHome, { type PlayerTab } from './components/home/PlayerHome.vue'
import PlayerLobbyBar from './components/lobby/PlayerLobbyBar.vue'
import SaveProblems from './components/shared/SaveProblems.vue'
import StartScreen from './components/home/StartScreen.vue'
import { DATA_PROBLEMS } from './data/load'
import { campaignHomebrew, campaignRuleset, useCampaigns, type CreationRules } from './logic/campaign/campaigns'
import { applyHomebrew, findReceived, type HomebrewKind, type UsedHomebrew } from './logic/homebrew/homebrew'
import { isInPlay } from './logic/character/character'
import { bringCharacter, bringCopy, canBring, keepDraft } from './logic/lobby/bringing'
import { hosted } from './logic/lobby/hostState'
import { joined } from './logic/lobby/joinState'
import { normalizeCode } from './logic/lobby/protocol'
import { resumeLobby } from './logic/lobby/resume'
import { findRuleset, rulesetDatasetId, STANDARD_RULESET } from './logic/rulesets/rulesets'
import { useCharacters } from './logic/character/storage'
import { describeTime } from './logic/shared/time'
import type { Character } from './types'

// The rules come with all their notes: loaded when they're first opened.
const RulesView = defineAsyncComponent(() => import('./components/rules/RulesView.vue'))

// The flow: pick Player or GM.
// Player: their home, to make a character or join a game (the GM's lobby), and bring a character there.
// GM: campaigns (settings, characters, lore, encounters), hosting a lobby for one of them, and homebrew.
// The rules can be opened from anywhere, over whatever's on screen.

type View =
  | { name: 'start' }
  | { name: 'home'; tab: PlayerTab }
  | { name: 'join' }
  /**
   * The creator: a player's character, or a GM's ready-to-go one for a campaign. `ruleset`: the one picked for a new
   * character outside a campaign, by hash: the Standard one if none. `from`: a draft a new one starts from, in a lobby.
   */
  | { name: 'create'; editing?: Character; readyFor?: string; ruleset?: string; from?: Character }
  /** `play`: on the Play tab. */
  | { name: 'sheet'; id: string; play?: boolean }
  /** A player in a lobby, while the GM has a downtime going on. */
  | { name: 'downtime' }
  | { name: 'gm' }
  | { name: 'campaigns' }
  | { name: 'campaign'; id: string; tab: CampaignTab }
  /** Picking a campaign to open a lobby for. */
  | { name: 'host' }
  | { name: 'lobby' }
  /** The GM's copy of a player's character. */
  | { name: 'copy'; campaignId: string; characterId: string; from: 'lobby' | 'campaign' }
  /** A ready-to-go character of a campaign's. */
  | { name: 'ready'; campaignId: string; characterId: string }
  | { name: 'homebrew' }
  /** A homebrew dataset, opened from the homebrew list or from a campaign's settings. */
  | { name: 'homebrew-edit'; id: string; fromCampaign?: string; fromTab?: CampaignTab; tab?: HomebrewKind }

/** A link with ?join=CODE opens the join screen with the code filled in. */
const linkCode = normalizeCode(new URLSearchParams(location.search).get('join') ?? '')

const { characters, save, remove, find } = useCharacters()
const campaigns = useCampaigns()

/** Where to start: after a reload, back in this tab's lobby. */
function firstView(): View {
  const session = resumeLobby(linkCode)
  if (session?.role === 'gm') return { name: 'lobby' }
  if (session?.role === 'player')
    return session.characterId && find(session.characterId)
      ? { name: 'sheet', id: session.characterId }
      : { name: 'home', tab: 'characters' }
  return linkCode ? { name: 'join' } : { name: 'start' }
}

const view = ref<View>(firstView())

const editing = computed(() => (view.value.name === 'create' ? view.value.editing : undefined))
const startingFrom = computed(() => (view.value.name === 'create' ? view.value.from : undefined))
const current = computed(() => (view.value.name === 'sheet' ? find(view.value.id) : undefined))

const GM_VIEWS: View['name'][] = ['gm', 'campaigns', 'campaign', 'host', 'lobby', 'copy', 'ready', 'homebrew', 'homebrew-edit']
const isGm = computed(
  () => GM_VIEWS.includes(view.value.name) || (view.value.name === 'create' && view.value.readyFor !== undefined),
)
const modeLabel = computed(() => (view.value.name === 'start' ? '' : isGm.value ? 'Game master' : 'Player'))

/** In a lobby as a player. */
const inLobby = computed(() => joined.value?.status === 'joined')

/** The campaign joined as a player, as the GM shows it. */
const joinedCampaign = computed(() => (joined.value?.campaign.id ? joined.value.campaign : null))

// ---------- Player ----------

function showHome(tab: PlayerTab = 'characters') {
  view.value = { name: 'home', tab }
}
function startCreate() {
  view.value = { name: 'create' }
}
function startEdit(character: Character) {
  view.value = { name: 'create', editing: character }
}
function openSheet(id: string) {
  view.value = { name: 'sheet', id }
}
function onRemove(id: string) {
  if (joined.value?.characterId === id) bringCharacter(null)
  remove(id)
}
function bring(id: string) {
  bringCharacter(id)
  openSheet(id)
}
/** A draft made with the campaign's rules: a copy of it, in play there. */
function bringCopyOf(draftId: string) {
  const id = bringCopy(draftId)
  if (id) openSheet(id)
}
/** A new character for the campaign, starting from one of the player's drafts. */
function startFrom(draftId: string) {
  const draft = find(draftId)
  if (draft) view.value = { name: 'create', from: draft }
}
/** A character in play: only its name changes. */
function rename(character: Character, name: string) {
  save({ ...character, name })
}

/** Above a player's character: a draft, or where it's in play. */
function sheetNote(character: Character): string {
  return character.campaign ? `In play: ${character.campaign.name || 'a campaign'}` : 'Draft'
}
function onJoined() {
  const brought = joined.value?.characterId
  if (brought && find(brought)) openSheet(brought)
  else showHome()
}

// ---------- The creator, for both ----------

/**
 * What a character is made with. A GM's ready-to-go character, or a player's in a lobby: the campaign's ruleset.
 * Editing one in a lobby too, if it's in play in that campaign. Otherwise: the ruleset picked, or the one the
 * character was made with (if the player still has it), or the Standard one.
 */
const creationRules = computed<CreationRules>(() => {
  const v = view.value
  if (v.name === 'create' && v.readyFor) {
    const campaign = campaigns.find(v.readyFor)
    if (campaign) return { ruleset: campaignRuleset(campaign), maker: 'gm', homebrew: campaign.settings.homebrew, campaign: null }
  }
  const editing = v.name === 'create' ? v.editing : undefined
  const campaign = joinedCampaign.value
  // Only drafts are edited: with their own ruleset, in a lobby too.
  if (v.name === 'create' && campaign && !editing) {
    return {
      ruleset: campaign.ruleset,
      maker: 'player',
      homebrew: campaign.homebrew?.id ?? null,
      campaign: { id: campaign.id, name: campaign.name },
    }
  }
  const ruleset = findRuleset(editing ? editing.ruleset : v.name === 'create' ? v.ruleset : undefined) ?? STANDARD_RULESET
  return { ruleset, maker: 'free', homebrew: rulesetDatasetId(ruleset), campaign: null }
})

function pickRuleset(hash: string) {
  if (view.value.name === 'create') view.value = { ...view.value, ruleset: hash }
}

function onSave(character: Character) {
  if (view.value.name === 'create' && view.value.readyFor) {
    const campaignId = view.value.readyFor
    campaigns.saveReady(campaignId, character)
    view.value = { name: 'ready', campaignId, characterId: character.id }
    return
  }
  save(character)
  // A new character made in a lobby is in play there, and kept as a draft too.
  if (view.value.name === 'create' && !view.value.editing && isInPlay(character)) keepDraft(character)
  // With nothing brought yet: bring it.
  if (inLobby.value && !joined.value?.characterId && canBring(character)) bringCharacter(character.id)
  openSheet(character.id)
}
function onCancel() {
  if (view.value.name !== 'create') return
  const { readyFor, editing } = view.value
  if (readyFor && editing) view.value = { name: 'ready', campaignId: readyFor, characterId: editing.id }
  else if (readyFor) showCampaign(readyFor, 'characters')
  else if (editing) openSheet(editing.id)
  else showHome()
}

// ---------- GM ----------

function showGm() {
  view.value = { name: 'gm' }
}
function showCampaign(id: string, tab: CampaignTab = 'overview') {
  view.value = { name: 'campaign', id, tab }
}
function showLobby() {
  view.value = { name: 'lobby' }
}
function showCopy(campaignId: string, characterId: string, from: 'lobby' | 'campaign') {
  view.value = { name: 'copy', campaignId, characterId, from }
}

const copy = computed(() => {
  if (view.value.name !== 'copy') return undefined
  const { campaignId, characterId } = view.value
  return campaigns.find(campaignId)?.characters.find((c) => c.character.id === characterId)
})
function backFromCopy() {
  if (view.value.name !== 'copy') return
  if (view.value.from === 'lobby') showLobby()
  else showCampaign(view.value.campaignId, 'characters')
}

const readyCampaign = computed(() => (view.value.name === 'ready' ? campaigns.find(view.value.campaignId) : undefined))
const ready = computed(() => {
  if (view.value.name !== 'ready') return undefined
  const { characterId } = view.value
  return readyCampaign.value?.ready.find((c) => c.id === characterId)
})

function backFromHomebrew() {
  if (view.value.name !== 'homebrew-edit') return
  if (view.value.fromCampaign) showCampaign(view.value.fromCampaign, view.value.fromTab)
  else view.value = { name: 'homebrew' }
}

// ---------- Homebrew in use ----------

/**
 * Whose data is on screen: that of a player's character (the campaign's or ruleset's it was made for), or of the GM's
 * campaign, for its characters too. Everywhere else, the game's own.
 */
const homebrewInUse = computed<UsedHomebrew | null>(() => {
  const v = view.value
  const ofCampaign = (id: string) => {
    const campaign = campaigns.find(id)
    return campaign ? campaignHomebrew(campaign) : null
  }
  switch (v.name) {
    case 'create':
      return v.readyFor ? ofCampaign(v.readyFor) : findReceived(v.editing?.homebrew ?? creationRules.value.homebrew)
    case 'sheet':
      return findReceived(current.value?.homebrew)
    case 'campaign':
      return ofCampaign(v.id)
    case 'copy':
    case 'ready':
      return ofCampaign(v.campaignId)
    default:
      // In a lobby, its campaign's: so the GM and the players work out the characters' numbers the same way.
      return hosted.value ? ofCampaign(hosted.value.campaignId) : (joined.value?.campaign.homebrew ?? null)
  }
})

// Before anything on screen is drawn with it, and again whenever the dataset changes.
watchEffect(() => applyHomebrew(homebrewInUse.value))

// ---------- The rules: over whatever's on screen, which stays as it was ----------

/** The notes opened, the last one shown. Empty: the rules are closed. */
const rulesTrail = ref<{ path: string; heading: string | null }[]>([])
const shownNote = computed(() => rulesTrail.value.at(-1))
let scrollBeforeRules = 0

function openRules(path = 'Overview', heading: string | null = null) {
  if (rulesTrail.value.length === 0) scrollBeforeRules = window.scrollY
  rulesTrail.value = [...rulesTrail.value, { path, heading }]
}
function rulesBack() {
  rulesTrail.value = rulesTrail.value.slice(0, -1)
}
function closeRules() {
  rulesTrail.value = []
}
// Closed: back where you were.
watch(
  () => rulesTrail.value.length === 0,
  (closed) => {
    if (closed) void nextTick(() => window.scrollTo({ top: scrollBeforeRules }))
  },
)

// A rules link opened in its own tab, e.g. #rules/Combat%2FHealth%20and%20Wounds: that note.
const rulesLink = /^#rules\/([^/]+)/.exec(location.hash)
if (rulesLink) openRules(decodeURIComponent(rulesLink[1]))

function goToStart() {
  closeRules()
  view.value = { name: 'start' }
}
</script>

<template>
  <header class="topbar">
    <button class="brand" @click="goToStart">Growth</button>
    <span class="muted">{{ modeLabel }}</span>
    <button type="button" class="link-button topbar-rules" :class="{ active: shownNote }" @click="openRules()">Rules</button>
    <!-- In a tab of its own: leaving this page would leave the lobby -->
    <a class="topbar-atlas" href="atlas/" target="_blank">Atlas</a>
  </header>

  <main>
    <RulesView
      v-if="shownNote"
      :path="shownNote.path"
      :heading="shownNote.heading"
      :back-label="rulesTrail.length > 1 ? 'Back' : 'Close the rules'"
      @open="openRules"
      @back="rulesBack"
      @close="closeRules"
    />

    <div v-show="!shownNote">
      <!-- Mistakes in the data files (data/json): what was left out or ignored -->
      <div v-if="DATA_PROBLEMS.length" class="panel data-problems" role="alert">
        <h2>The game data has mistakes</h2>
        <p class="small">Found in the JSON files in <code>src/data/json</code>. The app still works, without what's listed.</p>
        <ul class="small">
          <li v-for="problem in DATA_PROBLEMS" :key="problem">{{ problem }}</li>
        </ul>
      </div>

      <SaveProblems />

      <!-- A player in a lobby: shown on every player screen but the join screen -->
      <PlayerLobbyBar
        v-if="!isGm && view.name !== 'join' && view.name !== 'start'"
        @pick="showHome('characters')"
        @encyclopedia="showHome('encyclopedia')"
        @downtime="view = { name: 'downtime' }"
        @fight="(id) => (view = { name: 'sheet', id, play: true })"
        @left="showHome()"
      />

      <StartScreen v-if="view.name === 'start'" @player="showHome()" @gm="showGm" />

      <!-- Player -->
      <PlayerHome
        v-else-if="view.name === 'home'"
        :characters="characters"
        :tab="view.tab"
        @create="startCreate"
        @join="view = { name: 'join' }"
        @open="openSheet"
        @remove="onRemove"
        @bring="bring"
        @bring-copy="bringCopyOf"
        @start-from="startFrom"
        @tab="showHome"
      />
      <JoinLobby v-else-if="view.name === 'join'" :code="linkCode" @joined="onJoined" @back="showHome()" />
      <DowntimeView v-else-if="view.name === 'downtime'" @back="showHome()" @pick="showHome('characters')" />
      <CharacterCreator
        v-else-if="view.name === 'create'"
        :key="editing?.id ?? startingFrom?.id ?? 'new'"
        :initial="editing"
        :from="startingFrom"
        :rules="creationRules"
        @save="onSave"
        @cancel="onCancel"
        @ruleset="pickRuleset"
      />
      <CharacterSheet
        v-else-if="view.name === 'sheet' && current"
        :key="`${current.id}/${view.play}`"
        :character="current"
        :start-on-play="view.play"
        :no-play="!isInPlay(current)"
        :rename-only="isInPlay(current)"
        :note="sheetNote(current)"
        @edit="startEdit(current)"
        @rename="(name) => current && rename(current, name)"
        @change="save"
        @back="showHome()"
      />

      <!-- GM -->
      <GmHome
        v-else-if="view.name === 'gm'"
        @campaigns="view = { name: 'campaigns' }"
        @host="view = { name: 'host' }"
        @homebrew="view = { name: 'homebrew' }"
        @lobby="showLobby"
        @back="view = { name: 'start' }"
      />
      <CampaignList v-else-if="view.name === 'campaigns'" @campaign="showCampaign" @back="showGm" />
      <HostLobby
        v-else-if="view.name === 'host'"
        @lobby="showLobby"
        @campaigns="view = { name: 'campaigns' }"
        @back="showGm"
      />
      <CampaignView
        v-else-if="view.name === 'campaign'"
        :id="view.id"
        :tab="view.tab"
        @back="view = { name: 'campaigns' }"
        @lobby="showLobby"
        @tab="(tab) => view.name === 'campaign' && showCampaign(view.id, tab)"
        @view-copy="(characterId) => view.name === 'campaign' && showCopy(view.id, characterId, 'campaign')"
        @create-ready="view.name === 'campaign' && (view = { name: 'create', readyFor: view.id })"
        @view-ready="(characterId) => view.name === 'campaign' && (view = { name: 'ready', campaignId: view.id, characterId })"
        @homebrew="
          (id, kind) =>
            view.name === 'campaign' &&
            (view = { name: 'homebrew-edit', id, fromCampaign: view.id, fromTab: view.tab, tab: kind })
        "
      />
      <GmLobby
        v-else-if="view.name === 'lobby'"
        @back="showGm"
        @campaign="showCampaign"
        @view="(campaignId, characterId) => showCopy(campaignId, characterId, 'lobby')"
      />
      <CharacterSheet
        v-else-if="view.name === 'copy' && copy"
        :character="copy.character"
        view-only
        :back-label="view.from === 'lobby' ? 'Lobby' : 'Campaign'"
        :note="`${copy.player}'s character · your copy, from ${describeTime(copy.savedAt)}`"
        @back="backFromCopy"
      />
      <CharacterSheet
        v-else-if="view.name === 'ready' && ready && readyCampaign"
        :character="ready"
        no-play
        back-label="Campaign"
        :note="`Ready-to-go character · ${readyCampaign.name}`"
        @edit="view.name === 'ready' && (view = { name: 'create', editing: ready, readyFor: view.campaignId })"
        @back="view.name === 'ready' && showCampaign(view.campaignId, 'characters')"
      />
      <HomebrewList
        v-else-if="view.name === 'homebrew'"
        @open="(id) => (view = { name: 'homebrew-edit', id })"
        @back="showGm"
      />
      <HomebrewEditor
        v-else-if="view.name === 'homebrew-edit'"
        :key="view.id"
        :id="view.id"
        :start-tab="view.tab"
        :back-label="view.fromCampaign ? 'Campaign' : 'Homebrew'"
        @back="backFromHomebrew"
      />
      <p v-else class="muted">
        That's gone. <button type="button" class="link-button" @click="goToStart">Start over</button>
      </p>
    </div>
  </main>

  <footer class="app-version">v{{ version }}</footer>
</template>
