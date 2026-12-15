<script setup lang="ts">
import { computed, ref } from 'vue'
import CampaignView, { type CampaignTab } from './components/CampaignView.vue'
import CharacterCreator from './components/CharacterCreator.vue'
import CharacterSheet from './components/CharacterSheet.vue'
import GmHome from './components/GmHome.vue'
import GmLobby from './components/GmLobby.vue'
import JoinLobby from './components/JoinLobby.vue'
import PlayerHome, { type PlayerTab } from './components/PlayerHome.vue'
import PlayerLobbyBar from './components/PlayerLobbyBar.vue'
import StartScreen from './components/StartScreen.vue'
import { DATA_PROBLEMS } from './data/load'
import { useCampaigns } from './logic/campaigns'
import { bringCharacter, canBring, joined, normalizeCode, resumeLobby } from './logic/lobby'
import { useCharacters } from './logic/storage'
import { describeTime } from './logic/time'
import type { Character } from './types'

// The flow: pick Player or GM.
// Player: their home, to make a character or join a game (the GM's lobby), and bring a character there.
// GM: campaigns (characters, lore, encounters), and a lobby for one of them, where the players' characters show up.

type View =
  | { name: 'start' }
  | { name: 'home'; tab: PlayerTab }
  | { name: 'join' }
  /** The creator: a player's character, or a GM's ready-to-go one for a campaign. */
  | { name: 'create'; editing?: Character; readyFor?: string }
  | { name: 'sheet'; id: string }
  | { name: 'gm' }
  | { name: 'campaign'; id: string; tab: CampaignTab }
  | { name: 'lobby' }
  /** The GM's copy of a player's character. */
  | { name: 'copy'; campaignId: string; characterId: string; from: 'lobby' | 'campaign' }
  /** A ready-to-go character of a campaign's. */
  | { name: 'ready'; campaignId: string; characterId: string }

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
const current = computed(() => (view.value.name === 'sheet' ? find(view.value.id) : undefined))

const isGm = computed(
  () =>
    ['gm', 'campaign', 'lobby', 'copy', 'ready'].includes(view.value.name) ||
    (view.value.name === 'create' && view.value.readyFor !== undefined),
)
const modeLabel = computed(() => (view.value.name === 'start' ? '' : isGm.value ? 'Game master' : 'Player'))

/** In a lobby as a player. */
const inLobby = computed(() => joined.value?.status === 'joined')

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
function onJoined() {
  const brought = joined.value?.characterId
  if (brought && find(brought)) openSheet(brought)
  else showHome()
}

// ---------- The creator, for both ----------

function onSave(character: Character) {
  if (view.value.name === 'create' && view.value.readyFor) {
    const campaignId = view.value.readyFor
    campaigns.saveReady(campaignId, character)
    view.value = { name: 'ready', campaignId, characterId: character.id }
    return
  }
  save(character)
  // A new character made in a lobby, with nothing brought yet: bring it.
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
</script>

<template>
  <header class="topbar">
    <button class="brand" @click="view = { name: 'start' }">Tomes and Homes</button>
    <span class="muted">{{ modeLabel }}</span>
  </header>

  <main>
    <!-- Mistakes in the data files (data/json): what was left out or ignored -->
    <div v-if="DATA_PROBLEMS.length" class="panel data-problems" role="alert">
      <h2>The game data has mistakes</h2>
      <p class="small">Found in the JSON files in <code>src/data/json</code>. The app still works, without what's listed.</p>
      <ul class="small">
        <li v-for="problem in DATA_PROBLEMS" :key="problem">{{ problem }}</li>
      </ul>
    </div>

    <!-- A player in a lobby: shown on every player screen but the join screen -->
    <PlayerLobbyBar
      v-if="!isGm && view.name !== 'join' && view.name !== 'start'"
      @pick="showHome('characters')"
      @encyclopedia="showHome('encyclopedia')"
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
      @tab="showHome"
    />
    <JoinLobby v-else-if="view.name === 'join'" :code="linkCode" @joined="onJoined" @back="showHome()" />
    <CharacterCreator
      v-else-if="view.name === 'create'"
      :key="editing?.id ?? 'new'"
      :initial="editing"
      @save="onSave"
      @cancel="onCancel"
    />
    <CharacterSheet
      v-else-if="view.name === 'sheet' && current"
      :character="current"
      @edit="startEdit(current)"
      @back="showHome()"
    />

    <!-- GM -->
    <GmHome v-else-if="view.name === 'gm'" @campaign="showCampaign" @lobby="showLobby" @back="view = { name: 'start' }" />
    <CampaignView
      v-else-if="view.name === 'campaign'"
      :id="view.id"
      :tab="view.tab"
      @back="showGm"
      @lobby="showLobby"
      @tab="(tab) => view.name === 'campaign' && showCampaign(view.id, tab)"
      @view-copy="(characterId) => view.name === 'campaign' && showCopy(view.id, characterId, 'campaign')"
      @create-ready="view.name === 'campaign' && (view = { name: 'create', readyFor: view.id })"
      @view-ready="(characterId) => view.name === 'campaign' && (view = { name: 'ready', campaignId: view.id, characterId })"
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
      :note="`${copy.player}'s character. Your copy, from ${describeTime(copy.savedAt)}.`"
      @back="backFromCopy"
    />
    <CharacterSheet
      v-else-if="view.name === 'ready' && ready && readyCampaign"
      :character="ready"
      no-play
      back-label="Campaign"
      :note="`A ready-to-go character for ${readyCampaign.name}. Give it to a player from the lobby.`"
      @edit="view.name === 'ready' && (view = { name: 'create', editing: ready, readyFor: view.campaignId })"
      @back="view.name === 'ready' && showCampaign(view.campaignId, 'characters')"
    />
    <p v-else class="muted">
      That's gone. <button type="button" class="link-button" @click="view = { name: 'start' }">Start over</button>
    </p>
  </main>
</template>
