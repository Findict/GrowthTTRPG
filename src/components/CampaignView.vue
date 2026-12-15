<script setup lang="ts">
import { computed } from 'vue'
import CampaignCharacters from './CampaignCharacters.vue'
import CampaignEncounters from './CampaignEncounters.vue'
import CampaignLore from './CampaignLore.vue'
import { useCampaigns } from '../logic/campaigns'
import { closeLobby, hosted, hostLobby } from '../logic/lobby'

// One campaign, for the GM, in tabs: its lobby and settings, its characters, its lore, and encounters (draft).

export type CampaignTab = 'overview' | 'characters' | 'lore' | 'encounters'

const props = defineProps<{ id: string; tab: CampaignTab }>()
const emit = defineEmits<{
  back: []
  lobby: []
  tab: [tab: CampaignTab]
  viewCopy: [characterId: string]
  createReady: []
  viewReady: [characterId: string]
}>()

const { find, update, setSettings, remove } = useCampaigns()

const campaign = computed(() => find(props.id))
const isHosted = computed(() => hosted.value?.campaignId === props.id)
/** Another campaign's lobby is open: opening this one closes it. */
const otherHosted = computed(() => hosted.value !== null && !isHosted.value)

const TABS = computed<{ id: CampaignTab; label: string; count?: string }[]>(() => [
  { id: 'overview', label: 'Overview' },
  {
    id: 'characters',
    label: 'Characters',
    count: String((campaign.value?.ready.length ?? 0) + (campaign.value?.characters.length ?? 0)),
  },
  { id: 'lore', label: 'Locations & lore', count: String(campaign.value?.lore.length ?? 0) },
  { id: 'encounters', label: 'Encounters', count: 'draft' }, // Encounters (draft)
])

function rename(event: Event) {
  const name = (event.target as HTMLInputElement).value.trim()
  if (name) update(props.id, { name })
}

function describe(event: Event) {
  update(props.id, { description: (event.target as HTMLTextAreaElement).value.trim() })
}

function setOwnCharacters(event: Event) {
  setSettings(props.id, { ownCharacters: (event.target as HTMLInputElement).checked })
}

function openLobby() {
  if (otherHosted.value && !confirm('Another campaign has a lobby open. Close it, and open one for this campaign?')) return
  hostLobby(props.id)
  emit('lobby')
}

function deleteCampaign() {
  if (!campaign.value) return
  if (
    !confirm(
      `Delete ${campaign.value.name}, with its characters, lore and encounters? Players keep their own characters. This can't be undone.`,
    )
  )
    return
  if (isHosted.value) closeLobby()
  remove(props.id)
  emit('back')
}
</script>

<template>
  <section class="stack">
    <div class="row between">
      <button @click="emit('back')">← Campaigns</button>
      <button v-if="isHosted" class="primary" @click="emit('lobby')">Lobby: {{ hosted?.code }}</button>
    </div>

    <p v-if="!campaign" class="muted">This campaign doesn't exist any more.</p>
    <template v-else>
      <h1>{{ campaign.name }}</h1>

      <nav class="tabs" role="tablist" aria-label="Campaign">
        <button
          v-for="t in TABS"
          :key="t.id"
          role="tab"
          :aria-selected="tab === t.id"
          :class="{ active: tab === t.id }"
          @click="emit('tab', t.id)"
        >
          {{ t.label }}<span v-if="t.count" class="tab-count">{{ t.count }}</span>
        </button>
      </nav>

      <div v-if="tab === 'overview'" class="stack" role="tabpanel">
        <div class="panel stack">
          <div class="panel-head">
            <h2>Lobby</h2>
            <span v-if="isHosted" class="muted small">Open: code {{ hosted?.code }}</span>
          </div>
          <div class="row wrap">
            <button v-if="isHosted" class="primary" @click="emit('lobby')">Go to the lobby</button>
            <button v-else class="primary" @click="openLobby">Open a lobby for this campaign</button>
            <span v-if="campaign.lobbyCode && !isHosted" class="muted small">
              It opens under code {{ campaign.lobbyCode }} again if that's free, so players can rejoin with it.
            </span>
          </div>
        </div>

        <div class="panel stack">
          <div class="panel-head">
            <h2>Settings</h2>
          </div>
          <label class="inline">
            <input type="checkbox" :checked="campaign.settings.ownCharacters" @change="setOwnCharacters" />
            Players can bring their own characters, and make new ones
          </label>
          <p class="muted small">
            {{
              campaign.settings.ownCharacters
                ? 'You can still give them ready-to-go characters from the lobby.'
                : 'Players play the ready-to-go characters you give them from the lobby.'
            }}
          </p>
        </div>

        <div class="panel stack">
          <div class="panel-head">
            <h2>About</h2>
          </div>
          <label>
            Name
            <input :value="campaign.name" maxlength="80" @change="rename" />
          </label>
          <label>
            Description
            <textarea :value="campaign.description" rows="3" @change="describe" />
          </label>
          <p class="muted small">Players see the name and description when they join.</p>
        </div>

        <div class="row">
          <button class="danger" @click="deleteCampaign">Delete campaign</button>
        </div>
      </div>

      <CampaignCharacters
        v-else-if="tab === 'characters'"
        :campaign="campaign"
        role="tabpanel"
        @create-ready="emit('createReady')"
        @view-ready="(id) => emit('viewReady', id)"
        @view-copy="(id) => emit('viewCopy', id)"
      />
      <CampaignLore v-else-if="tab === 'lore'" :campaign="campaign" role="tabpanel" />
      <!-- Encounters (draft) -->
      <CampaignEncounters v-else-if="tab === 'encounters'" :campaign="campaign" role="tabpanel" />
    </template>
  </section>
</template>
