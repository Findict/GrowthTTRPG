<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import HelpButton from './HelpButton.vue'
import { useCampaigns } from '../logic/campaigns'
import { hosted, hostLobby } from '../logic/lobby'

// The GM's start: their campaigns, a new one, and opening a lobby for one.

const emit = defineEmits<{ campaign: [id: string]; lobby: []; back: [] }>()

const { campaigns, create, find } = useCampaigns()

/** Most recently changed first. */
const sorted = computed(() => [...campaigns.value].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))

const hostedCampaign = computed(() => (hosted.value ? find(hosted.value.campaignId) : undefined))

// Opening a lobby: which campaign to run. The most recent one unless picked.
const toHost = ref('')
watch(
  sorted,
  (list) => {
    if (!list.some((campaign) => campaign.id === toHost.value)) toHost.value = list[0]?.id ?? ''
  },
  { immediate: true },
)

function openLobby() {
  if (!toHost.value) return
  hostLobby(toHost.value)
  emit('lobby')
}

// A new campaign.
const newName = ref('')
const newDescription = ref('')

function createCampaign() {
  const name = newName.value.trim()
  if (!name) return
  const campaign = create(name, newDescription.value.trim())
  newName.value = ''
  newDescription.value = ''
  emit('campaign', campaign.id)
}
</script>

<template>
  <section class="stack">
    <div class="row between">
      <button @click="emit('back')">← Back</button>
    </div>
    <h1>Game master</h1>

    <div v-if="hosted" class="panel row between wrap">
      <span>
        Your lobby for <strong>{{ hostedCampaign?.name ?? 'a campaign' }}</strong> is open: code
        <strong class="lobby-code-inline">{{ hosted.code }}</strong>
      </span>
      <button class="primary" @click="emit('lobby')">Go to the lobby</button>
    </div>

    <div v-else class="panel stack">
      <div class="panel-head">
        <h2>Open a lobby</h2>
      </div>
      <HelpButton title="Lobbies">
        <p>
          A lobby lets your players join from their own devices. Open one for the campaign you're running, and give
          them its code or link.
        </p>
        <p>
          It runs in this browser: keep this tab open while you play. Each player's character stays on their own
          device, and the campaign keeps a copy of it, in case they lose theirs.
        </p>
      </HelpButton>
      <p v-if="campaigns.length === 0" class="muted">Make a campaign first: a lobby runs one campaign.</p>
      <div v-else class="row wrap">
        <label class="grow">
          Campaign to run
          <select v-model="toHost">
            <option v-for="campaign in sorted" :key="campaign.id" :value="campaign.id">{{ campaign.name }}</option>
          </select>
        </label>
        <button class="primary align-end" :disabled="!toHost" @click="openLobby">Open lobby</button>
      </div>
    </div>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Campaigns</h2>
        <span class="muted small">{{ campaigns.length }}</span>
      </div>
      <p v-if="campaigns.length === 0" class="muted">No campaigns yet.</p>
      <ul class="character-list campaign-list">
        <li v-for="campaign in sorted" :key="campaign.id">
          <button class="character-link" @click="emit('campaign', campaign.id)">
            <strong>{{ campaign.name }}</strong>
            <span v-if="campaign.description" class="muted small campaign-blurb">{{ campaign.description }}</span>
            <span class="muted small">
              {{ campaign.characters.length }} {{ campaign.characters.length === 1 ? 'character' : 'characters' }}
            </span>
          </button>
        </li>
      </ul>
    </div>

    <form class="panel stack" @submit.prevent="createCampaign">
      <div class="panel-head">
        <h2>New campaign</h2>
      </div>
      <label>
        Name
        <input v-model="newName" maxlength="80" placeholder="The Sunken Library" />
      </label>
      <label>
        Description
        <textarea v-model="newDescription" rows="3" placeholder="For you and your players: what it's about" />
      </label>
      <div class="row">
        <button type="submit" class="primary" :disabled="!newName.trim()">Make campaign</button>
      </div>
    </form>
  </section>
</template>
