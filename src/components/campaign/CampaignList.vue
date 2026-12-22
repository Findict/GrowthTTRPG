<script setup lang="ts">
import { computed, ref } from 'vue'
import { useCampaigns } from '@/logic/campaign/campaigns'
import { readExport } from '@/logic/campaign/exports'
import { findHomebrew, useHomebrew } from '@/logic/homebrew/homebrew'
import { hosted } from '@/logic/lobby/lobby'

// The GM's campaigns: open one to change it, make a new one, or load one from a campaign file (logic/campaign/exports).

const emit = defineEmits<{ campaign: [id: string]; back: [] }>()

const { campaigns, create, find, put } = useCampaigns()
const { adopt } = useHomebrew()

const fileInput = ref<HTMLInputElement | null>(null)
const loadError = ref('')

/**
 * A campaign file: the campaign, with its id, so the characters in play in it still count as its own. One already
 * here is replaced, if the GM says so. Its homebrew goes into theirs.
 */
async function onLoad(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const read = readExport(await file.text())
  if ('error' in read) {
    loadError.value = read.error
    return
  }
  if (!read.campaign) {
    loadError.value = `That's a ${read.kind} file, not a campaign: load it as rules, in a campaign's settings.`
    return
  }
  const existing = typeof read.campaign.id === 'string' ? find(read.campaign.id) : undefined
  if (
    existing &&
    !confirm(`You have ${existing.name} already. Replace it with the one in the file? What's in yours now is lost.`)
  )
    return
  loadError.value = ''
  const dataset = read.dataset ? adopt(read.dataset) : null
  const settings = { ...read.settings, ...read.campaign.settings, homebrew: dataset?.id ?? null }
  const campaign = put({ ...read.campaign, settings })
  emit('campaign', campaign.id)
}

/** Most recently changed first. */
const sorted = computed(() => [...campaigns.value].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))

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
      <button @click="emit('back')">← Game master</button>
    </div>
    <h1>Campaigns</h1>

    <div class="panel stack">
      <div class="panel-head">
        <h2>Your campaigns</h2>
        <span class="muted small">{{ campaigns.length }}</span>
      </div>
      <p v-if="campaigns.length === 0" class="muted">No campaigns yet.</p>
      <div class="row wrap">
        <button type="button" class="small" @click="fileInput?.click()">Load a campaign file</button>
        <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="onLoad" />
        <span class="muted small">Download one from a campaign's Overview, to keep it or move it to another computer.</span>
      </div>
      <p v-if="loadError" class="small error" role="alert">{{ loadError }}</p>
      <ul class="character-list campaign-list">
        <li v-for="campaign in sorted" :key="campaign.id">
          <button class="character-link" @click="emit('campaign', campaign.id)">
            <strong>{{ campaign.name }}</strong>
            <span v-if="campaign.description" class="muted small campaign-blurb">{{ campaign.description }}</span>
            <span class="muted small">
              {{ campaign.characters.length }} {{ campaign.characters.length === 1 ? 'character' : 'characters' }}
              <template v-if="campaign.settings.homebrew">
                · homebrew: {{ findHomebrew(campaign.settings.homebrew)?.name ?? 'missing' }}
              </template>
              <template v-if="hosted?.campaignId === campaign.id"> · lobby open</template>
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
      <p class="muted small">Its settings, like homebrew, starting levels and draft mode, are in the campaign once it's made.</p>
      <div class="row">
        <button type="submit" class="primary" :disabled="!newName.trim()">Make campaign</button>
      </div>
    </form>
  </section>
</template>
